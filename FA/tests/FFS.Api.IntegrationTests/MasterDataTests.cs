using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace FFS.Api.IntegrationTests;

public sealed class MasterDataTests(FFSApiFactory factory) : IClassFixture<FFSApiFactory>
{
    private const string Api = "/api/v1/";

    [Fact]
    public async Task Medicines_restore_and_batches_correct_with_a_reason()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var (_, batchId, suffix) = await StockedMedicineAsync(admin, 10);

        var expiry = DateOnly.FromDateTime(DateTime.Today).AddMonths(18);
        var batch = await Put(admin, $"inventory/batches/{batchId}", new
        {
            expiry, unitCost = 5.5m, location = "Shelf B2", reason = "Label misread at receipt"
        });
        batch.GetProperty("unitCost").GetDecimal().Should().Be(5.5m);
        batch.GetProperty("location").GetString().Should().Be("Shelf B2");
        (await Get(admin, $"inventory/batches/{batchId}")).GetProperty("expiry").GetString()
            .Should().Be(expiry.ToString("yyyy-MM-dd"));

        using (var noReason = await admin.PutAsJsonAsync(Api + $"inventory/batches/{batchId}",
                   new { expiry, unitCost = 5m, location = "", reason = "" }))
        {
            noReason.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        var medicineId = (await Post(admin, "inventory/medicines", new
        {
            generic = $"Unstocked {suffix}", form = "Tablet", schedule = "OTC",
            sku = $"UNST-{suffix}", unitPrice = 10m, costPrice = 4m
        })).GetProperty("id").GetGuid();
        using (var archived = await admin.DeleteAsync(Api + $"inventory/medicines/{medicineId}"))
        {
            archived.IsSuccessStatusCode.Should().BeTrue(await archived.Content.ReadAsStringAsync());
        }

        var restored = await Post(admin, $"inventory/medicines/{medicineId}/restore", new { });
        restored.GetProperty("isArchived").GetBoolean().Should().BeFalse();
    }

    [Fact]
    public async Task Stock_count_progress_can_be_saved_and_read_back()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var (_, batchId, _) = await StockedMedicineAsync(admin, 12);

        var count = await Post(admin, "inventory/stock-counts", new { batchIds = new[] { batchId } });
        var countId = count.GetProperty("id").GetGuid();

        await Put(admin, $"inventory/stock-counts/{countId}/lines", new { lines = new[] { new { batchId, counted = 11 } } });
        var saved = await Get(admin, $"inventory/stock-counts/{countId}");
        saved.GetProperty("status").GetString().Should().Be("Open");
        saved.GetProperty("lines")[0].GetProperty("counted").GetInt32().Should().Be(11);

        using var foreign = await admin.PutAsJsonAsync(Api + $"inventory/stock-counts/{countId}/lines",
            new { lines = new[] { new { batchId = Guid.NewGuid(), counted = 1 } } });
        foreign.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Draft_orders_edit_and_suppliers_with_open_orders_cannot_be_archived()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var (medicineId, _, suffix) = await StockedMedicineAsync(admin, 5);
        var supplierId = (await Post(admin, "procurement/suppliers", new
        {
            name = $"Archive supplier {suffix}", terms = "Net 30", paymentMethod = "Bank transfer"
        })).GetProperty("id").GetGuid();

        var expectedAt = DateOnly.FromDateTime(DateTime.Today.AddDays(3));
        var orderId = (await Post(admin, "procurement/orders", new
        {
            supplierId, expectedAt, lines = new[] { new { medicineId, orderedQty = 10, unitCost = 4m } }
        })).GetProperty("id").GetGuid();

        var edited = await Put(admin, $"procurement/orders/{orderId}", new
        {
            supplierId, expectedAt, note = "Revised quantity",
            lines = new[] { new { medicineId, orderedQty = 25, unitCost = 3.5m } }
        });
        edited.GetProperty("lines")[0].GetProperty("orderedQty").GetInt32().Should().Be(25);
        edited.GetProperty("note").GetString().Should().Be("Revised quantity");

        using (var blocked = await admin.PostAsJsonAsync(Api + $"procurement/suppliers/{supplierId}/archive", new { }))
        {
            blocked.IsSuccessStatusCode.Should().BeFalse();
        }

        await Post(admin, $"procurement/orders/{orderId}/send", new { });
        using (var sentEdit = await admin.PutAsJsonAsync(Api + $"procurement/orders/{orderId}", new
               {
                   supplierId, expectedAt, lines = new[] { new { medicineId, orderedQty = 1, unitCost = 1m } }
               }))
        {
            sentEdit.IsSuccessStatusCode.Should().BeFalse();
        }

        await Post(admin, $"procurement/orders/{orderId}/cancel", new { reason = "Not needed" });
        var archived = await Post(admin, $"procurement/suppliers/{supplierId}/archive", new { });
        archived.GetProperty("isArchived").GetBoolean().Should().BeTrue();
        (await Get(admin, "procurement/suppliers?archived=true&search=" + Uri.EscapeDataString($"Archive supplier {suffix}")))
            .GetProperty("items").GetArrayLength().Should().Be(1);
        (await Post(admin, $"procurement/suppliers/{supplierId}/restore", new { }))
            .GetProperty("isArchived").GetBoolean().Should().BeFalse();
    }

    [Fact]
    public async Task Cancelling_a_pending_supplier_return_puts_stock_back()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var (_, batchId, suffix) = await StockedMedicineAsync(admin, 10);
        var supplierId = (await Post(admin, "procurement/suppliers", new
        {
            name = $"Return supplier {suffix}", terms = "Net 30", paymentMethod = "Bank transfer"
        })).GetProperty("id").GetGuid();

        var returned = await Post(admin, "procurement/returns", new
        {
            supplierId, batchId, quantity = 4, reason = "Damaged in transit"
        });
        (await Get(admin, $"inventory/batches/{batchId}")).GetProperty("quantityOnHand").GetInt32().Should().Be(6);

        var cancelled = await Post(admin, $"procurement/returns/{returned.GetProperty("id").GetGuid()}/cancel",
            new { reason = "Supplier refused collection" });
        cancelled.GetProperty("status").GetString().Should().Be("cancelled");
        (await Get(admin, $"inventory/batches/{batchId}")).GetProperty("quantityOnHand").GetInt32().Should().Be(10);
    }

    [Fact]
    public async Task Pending_prescriptions_edit_and_reject_unknown_attachments()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var (medicineId, _, suffix) = await StockedMedicineAsync(admin, 10);
        var doctorId = (await Post(admin, "dispensing/doctors", new
        {
            name = $"Edit prescriber {suffix}", specialty = "General practice", licence = $"LIC-{suffix}"
        })).GetProperty("id").GetGuid();
        var patientId = (await Post(admin, "dispensing/patients", new { name = $"Edit patient {suffix}", age = 40, sex = "Male" }))
            .GetProperty("id").GetGuid();
        var issuedAt = DateOnly.FromDateTime(DateTime.Today);

        var prescription = await Post(admin, "dispensing/prescriptions", new
        {
            patientId, doctorId, issuedAt, lines = new[] { new { medicineId, quantity = 2 } }
        });
        var prescriptionId = prescription.GetProperty("id").GetGuid();

        var edited = await Put(admin, $"dispensing/prescriptions/{prescriptionId}", new
        {
            patientId, doctorId, issuedAt, note = "Dose corrected", lines = new[] { new { medicineId, quantity = 5 } }
        });
        edited.GetProperty("lines")[0].GetProperty("quantity").GetInt32().Should().Be(5);

        using (var badAttachment = await admin.PutAsJsonAsync(Api + $"dispensing/prescriptions/{prescriptionId}", new
               {
                   patientId, doctorId, issuedAt, attachmentId = Guid.NewGuid(),
                   lines = new[] { new { medicineId, quantity = 5 } }
               }))
        {
            badAttachment.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        await Post(admin, $"dispensing/doctors/{doctorId}/archive", new { });
        var doctors = await Get(admin, "dispensing/doctors?search=" + Uri.EscapeDataString($"Edit prescriber {suffix}"));
        doctors.GetProperty("items").GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Accounts_with_a_balance_and_branches_with_stock_cannot_be_archived()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();

        var account = await Post(admin, "billing/accounts", new { name = $"Archive account {suffix}", phone = "0911000000", creditLimit = 100m });
        await Post(admin, $"billing/accounts/{account.GetProperty("id").GetGuid()}/archive", new { });
        (await Get(admin, "billing/accounts?search=" + Uri.EscapeDataString($"Archive account {suffix}")))
            .GetProperty("items").GetArrayLength().Should().Be(0);

        using (var busy = await admin.PostAsJsonAsync(Api + $"branches/{factory.AdminBranchId}/archive", new { }))
        {
            busy.IsSuccessStatusCode.Should().BeFalse();
            (await busy.Content.ReadAsStringAsync()).Should().Contain("Move or close them");
        }

        var empty = await Post(admin, "branches", new { name = $"Empty branch {suffix}", code = $"E{suffix}", kind = "branch", state = "active" });
        var archived = await Post(admin, $"branches/{empty.GetProperty("id").GetGuid()}/archive", new { });
        archived.GetProperty("state").GetString().Should().Be("paused");
    }

    private async Task<(Guid MedicineId, Guid BatchId, string Suffix)> StockedMedicineAsync(HttpClient admin, int quantity)
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var medicineId = (await Post(admin, "inventory/medicines", new
        {
            generic = $"Master data {suffix}", form = "Tablet", schedule = "OTC",
            sku = $"MD-{suffix}", unitPrice = 10m, costPrice = 4m
        })).GetProperty("id").GetGuid();
        var batch = await Post(admin, "inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = $"MD-LOT-{suffix}",
            expiry = DateOnly.FromDateTime(DateTime.Today).AddYears(1), quantity, unitCost = 4m
        });
        return (medicineId, batch.GetProperty("id").GetGuid(), suffix);
    }

    private static async Task<JsonElement> Post(HttpClient client, string route, object body) =>
        await Data(await client.PostAsJsonAsync(Api + route, body));

    private static async Task<JsonElement> Put(HttpClient client, string route, object body) =>
        await Data(await client.PutAsJsonAsync(Api + route, body));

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
