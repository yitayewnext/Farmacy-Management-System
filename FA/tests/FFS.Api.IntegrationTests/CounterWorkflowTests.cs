using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace FFS.Api.IntegrationTests;

public sealed class CounterWorkflowTests(FFSApiFactory factory) : IClassFixture<FFSApiFactory>
{
    [Fact]
    public async Task Receiving_dispensing_and_payment_use_one_stock_and_financial_ledger()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        using var cashier = factory.CreateAuthorizedClient(factory.StaffToken);
        var expiry = DateOnly.FromDateTime(DateTime.Today.AddYears(1));
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var medicine = await Post(admin, "inventory/medicines", new
        {
            generic = "Test medicine",
            form = "Tablet",
            schedule = "Rx",
            sku = $"SKU-{suffix}",
            unitPrice = 10,
            costPrice = 4
        });
        var medicineId = medicine.GetProperty("id").GetGuid();
        var supplier = await Post(admin, "procurement/suppliers", new
        {
            name = $"Test supplier {suffix}",
            terms = "Net 30",
            paymentMethod = "Bank transfer"
        });
        var order = await Post(admin, "procurement/orders", new
        {
            supplierId = supplier.GetProperty("id").GetGuid(),
            expectedAt = DateOnly.FromDateTime(DateTime.Today.AddDays(1)),
            lines = new[] { new { medicineId, orderedQty = 40, unitCost = 4m } }
        });
        var orderId = order.GetProperty("id").GetGuid();
        await Post(admin, $"procurement/orders/{orderId}/send", new { });
        await Post(admin, "procurement/receipts", new
        {
            purchaseOrderId = orderId,
            branchId = factory.AdminBranchId,
            lines = new[] { new { medicineId, batchNo = $"LOT-{suffix}", expiry, quantity = 40, unitCost = 4m } }
        });

        var stockBefore = await Get(cashier, $"inventory/medicines/{medicineId}");
        stockBefore.GetProperty("medicine").GetProperty("available").GetInt32().Should().Be(40);
        var batchId = stockBefore.GetProperty("batches")[0].GetProperty("id").GetGuid();
        using (var forbidden = await cashier.PutAsJsonAsync(
            $"/api/v1/inventory/batches/{batchId}/quarantine", new { quarantined = true }))
        {
            forbidden.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }
        using (var quarantined = await admin.PutAsJsonAsync(
            $"/api/v1/inventory/batches/{batchId}/quarantine", new { quarantined = true }))
        {
            quarantined.StatusCode.Should().Be(HttpStatusCode.OK);
            var batch = await Data(quarantined);
            batch.GetProperty("quarantined").GetBoolean().Should().BeTrue();
        }
        using (var released = await admin.PutAsJsonAsync(
            $"/api/v1/inventory/batches/{batchId}/quarantine", new { quarantined = false }))
        {
            released.StatusCode.Should().Be(HttpStatusCode.OK);
        }

        var doctor = await Post(cashier, "dispensing/doctors", new { name = "Test prescriber", specialty = "General practice", licence = $"LIC-{suffix}" });
        var patient = await Post(cashier, "dispensing/patients", new { name = "Test patient", age = 35, sex = "Female" });
        var lines = new[] { new { medicineId, quantity = 3 } };
        var prescription = await Post(cashier, "dispensing/prescriptions", new
        {
            patientId = patient.GetProperty("id").GetGuid(),
            doctorId = doctor.GetProperty("id").GetGuid(),
            issuedAt = DateOnly.FromDateTime(DateTime.Today),
            lines
        });
        var prescriptionId = prescription.GetProperty("id").GetGuid();
        await Post(cashier, $"dispensing/prescriptions/{prescriptionId}/verify", new { });
        var dispense = await Post(cashier, "dispensing/dispenses", new { prescriptionId, lines });
        dispense.GetProperty("lines")[0].GetProperty("batchId").GetGuid().Should().Be(batchId);

        var stockAfter = await Get(cashier, $"inventory/medicines/{medicineId}");
        stockAfter.GetProperty("medicine").GetProperty("onHand").GetInt32().Should().Be(37);
        var invoice = (await Get(cashier, "billing/invoices")).GetProperty("items").EnumerateArray()
            .Single(item => item.GetProperty("lines").EnumerateArray().Any(line => line.GetProperty("medicineId").GetGuid() == medicineId));
        var invoiceId = invoice.GetProperty("id").GetGuid();
        var balance = invoice.GetProperty("balance").GetDecimal();
        balance.Should().BeGreaterThan(0m);
        await Post(cashier, $"billing/invoices/{invoiceId}/payments", new { amount = balance, method = "Cash" });
        (await Get(cashier, $"billing/invoices/{invoiceId}")).GetProperty("balance").GetDecimal().Should().Be(0);

        var count = await Post(admin, "inventory/stock-counts", new { batchIds = new[] { batchId } });
        var countId = count.GetProperty("id").GetGuid();
        await Post(admin, $"inventory/stock-counts/{countId}/submit", new { lines = new[] { new { batchId, counted = 36 } } });
        await Post(admin, $"inventory/stock-counts/{countId}/approve", new { });
        (await Get(cashier, $"inventory/medicines/{medicineId}")).GetProperty("medicine").GetProperty("onHand").GetInt32().Should().Be(36);

        var date = DateOnly.FromDateTime(DateTime.Today);
        var preview = await Get(admin, $"finance/day-closes/preview?businessDate={date:yyyy-MM-dd}");
        preview.GetProperty("snapshot").GetProperty("collectedCash").GetDecimal().Should().BeGreaterThanOrEqualTo(balance);
        var close = await Post(admin, "finance/day-closes", new { businessDate = date, countedCash = balance });
        close.GetProperty("number").GetString().Should().NotBeNullOrWhiteSpace();
    }

    private static async Task<JsonElement> Post(HttpClient client, string route, object body)
    {
        using var response = await client.PostAsJsonAsync("/api/v1/" + route, body);
        return await Data(response);
    }

    private static async Task<JsonElement> Get(HttpClient client, string route)
    {
        using var response = await client.GetAsync("/api/v1/" + route);
        return await Data(response);
    }

    private static async Task<JsonElement> Data(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue(
            "{0} returned {1}: {2}", response.RequestMessage?.RequestUri, response.StatusCode, body);
        using var json = JsonDocument.Parse(body);
        return json.RootElement.GetProperty("data").Clone();
    }
}
