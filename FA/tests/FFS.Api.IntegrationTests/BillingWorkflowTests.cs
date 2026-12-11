using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace FFS.Api.IntegrationTests;

public sealed class BillingWorkflowTests(FFSApiFactory factory) : IClassFixture<FFSApiFactory>
{
    private const string Api = "/api/v1/";

    [Fact]
    public async Task A_paid_walk_in_invoice_can_be_refunded_then_voided_with_stock_restored()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var suffix = Guid.NewGuid().ToString("N")[..8];

        var medicine = await Post(admin, "inventory/medicines", new
        {
            generic = $"Refund test {suffix}", form = "Tablet", schedule = "OTC",
            sku = $"REFUND-{suffix}", unitPrice = 10m, costPrice = 4m
        });
        var medicineId = medicine.GetProperty("id").GetGuid();
        await Post(admin, "inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = $"REFUND-LOT-{suffix}",
            expiry = DateOnly.FromDateTime(DateTime.Today).AddYears(1), quantity = 10, unitCost = 4m
        });

        var invoice = await Post(admin, "billing/invoices", new
        {
            walkInName = "Refund customer", lines = new[] { new { medicineId, quantity = 2 } }
        });
        var invoiceId = invoice.GetProperty("id").GetGuid();
        var due = invoice.GetProperty("patientDue").GetDecimal();
        var receipt = await Post(admin, $"billing/invoices/{invoiceId}/payments", new { amount = due, method = "Cash" });
        var receiptId = receipt.GetProperty("id").GetGuid();
        (await OnHand(admin, medicineId)).Should().Be(8);

        using (var blocked = await admin.PostAsJsonAsync(Api + $"billing/invoices/{invoiceId}/void", new { reason = "Mistake" }))
        {
            blocked.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        using (var noReason = await admin.PostAsJsonAsync(Api + $"billing/payments/{receiptId}/refund", new { reason = "" }))
        {
            noReason.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        var refund = await Post(admin, $"billing/payments/{receiptId}/refund", new { reason = "Customer changed mind" });
        refund.GetProperty("amount").GetDecimal().Should().Be(-due);
        refund.GetProperty("refundOfPaymentId").GetGuid().Should().Be(receiptId);
        (await Get(admin, $"billing/invoices/{invoiceId}")).GetProperty("paid").GetDecimal().Should().Be(0);

        using (var twice = await admin.PostAsJsonAsync(Api + $"billing/payments/{receiptId}/refund", new { reason = "Again" }))
        {
            twice.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        var voided = await Post(admin, $"billing/invoices/{invoiceId}/void", new { reason = "Refunded" });
        voided.GetProperty("voidedAt").ValueKind.Should().NotBe(JsonValueKind.Null);
        (await OnHand(admin, medicineId)).Should().Be(10);
    }

    [Fact]
    public async Task Items_from_a_paid_walk_in_sale_can_be_returned_and_refunded()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var suffix = Guid.NewGuid().ToString("N")[..8];

        var medicine = await Post(admin, "inventory/medicines", new
        {
            generic = $"Return test {suffix}", form = "Tablet", schedule = "OTC",
            sku = $"RETURN-{suffix}", unitPrice = 10m, costPrice = 4m
        });
        var medicineId = medicine.GetProperty("id").GetGuid();
        await Post(admin, "inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = $"RETURN-LOT-{suffix}",
            expiry = DateOnly.FromDateTime(DateTime.Today).AddYears(1), quantity = 10, unitCost = 4m
        });

        var invoice = await Post(admin, "billing/invoices", new
        {
            walkInName = "Return customer", lines = new[] { new { medicineId, quantity = 3 } }
        });
        var invoiceId = invoice.GetProperty("id").GetGuid();
        var batchId = invoice.GetProperty("stockAllocations")[0].GetProperty("batchId").GetGuid();
        var request = new { medicineId, batchId, quantity = 1, reason = "Customer changed mind", disposition = "Restock" };

        using (var unpaid = await admin.PostAsJsonAsync(Api + $"billing/invoices/{invoiceId}/returns", request))
        {
            unpaid.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        var due = invoice.GetProperty("patientDue").GetDecimal();
        await Post(admin, $"billing/invoices/{invoiceId}/payments", new { amount = due, method = "Card" });
        (await OnHand(admin, medicineId)).Should().Be(7);

        var returned = await Post(admin, $"billing/invoices/{invoiceId}/returns", request);
        returned.GetProperty("quantity").GetInt32().Should().Be(1);
        returned.GetProperty("refundMethod").GetString().Should().Be("Card");
        var refund = returned.GetProperty("refund").GetDecimal();
        refund.Should().BeGreaterThan(0);
        (await OnHand(admin, medicineId)).Should().Be(8);

        var after = await Get(admin, $"billing/invoices/{invoiceId}");
        after.GetProperty("paid").GetDecimal().Should().Be(due - refund);
        after.GetProperty("balance").GetDecimal().Should().Be(0);
        after.GetProperty("stockAllocations")[0].GetProperty("returnedQuantity").GetInt32().Should().Be(1);

        using (var tooMany = await admin.PostAsJsonAsync(Api + $"billing/invoices/{invoiceId}/returns",
                   request with { quantity = 3 }))
        {
            tooMany.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        (await Get(admin, $"billing/invoices/{invoiceId}/returns")).GetArrayLength().Should().Be(1);
    }

    private static async Task<int> OnHand(HttpClient client, Guid medicineId) =>
        (await Get(client, $"inventory/medicines/{medicineId}")).GetProperty("medicine").GetProperty("onHand").GetInt32();

    private static async Task<JsonElement> Post(HttpClient client, string route, object body) =>
        await Data(await client.PostAsJsonAsync(Api + route, body));

    private static async Task<JsonElement> Get(HttpClient client, string route) =>
        await Data(await client.GetAsync(Api + route));

    private static async Task<JsonElement> Data(HttpResponseMessage response)
    {
        using (response)
        {
            var body = await response.Content.ReadAsStringAsync();
            response.IsSuccessStatusCode.Should().BeTrue(
                "{0} returned {1}: {2}", response.RequestMessage?.RequestUri, response.StatusCode, body);
            using var json = JsonDocument.Parse(body);
            return json.RootElement.GetProperty("data").Clone();
        }
    }
}
