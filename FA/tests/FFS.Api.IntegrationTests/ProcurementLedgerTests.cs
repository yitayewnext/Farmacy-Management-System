using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace FFS.Api.IntegrationTests;

public sealed class ProcurementLedgerTests(FFSApiFactory factory) : IClassFixture<FFSApiFactory>
{
    private const string Api = "/api/v1/";

    [Fact]
    public async Task Supplier_credit_and_on_time_rate_follow_receipts_and_payments()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var suffix = Guid.NewGuid().ToString("N")[..8];

        var medicine = await Post(admin, "inventory/medicines", new
        {
            generic = $"Ledger medicine {suffix}", form = "Tablet", schedule = "OTC",
            sku = $"LEDGER-{suffix}", unitPrice = 10m, costPrice = 4m
        });
        var medicineId = medicine.GetProperty("id").GetGuid();
        var supplier = await Post(admin, "procurement/suppliers", new
        {
            name = $"Ledger supplier {suffix}", terms = "Net 30", paymentMethod = "Bank transfer", creditLimit = 100m
        });
        var supplierId = supplier.GetProperty("id").GetGuid();

        var order = await Post(admin, "procurement/orders", new
        {
            supplierId,
            expectedAt = DateOnly.FromDateTime(DateTime.Today.AddDays(1)),
            lines = new[] { new { medicineId, orderedQty = 40, unitCost = 4m } }
        });
        var orderId = order.GetProperty("id").GetGuid();
        order.GetProperty("branchId").GetGuid().Should().Be(factory.AdminBranchId);
        order.GetProperty("creditWarning").GetString().Should().Contain("exceeds");

        await Post(admin, $"procurement/orders/{orderId}/send", new { });
        await Post(admin, "procurement/receipts", new
        {
            purchaseOrderId = orderId,
            branchId = factory.AdminBranchId,
            lines = new[]
            {
                new
                {
                    medicineId, batchNo = $"LEDGER-LOT-{suffix}",
                    expiry = DateOnly.FromDateTime(DateTime.Today.AddYears(1)), quantity = 40, unitCost = 4m
                }
            }
        });

        var received = await Get(admin, $"procurement/suppliers/{supplierId}");
        received.GetProperty("creditUsed").GetDecimal().Should().Be(160m);
        received.GetProperty("onTimeRate").GetDecimal().Should().Be(100m);

        await Post(admin, $"finance/suppliers/{supplierId}/payments", new { amount = 60m, method = "Bank transfer" });
        (await Get(admin, $"procurement/suppliers/{supplierId}")).GetProperty("creditUsed").GetDecimal().Should().Be(100m);

        var orders = await Get(admin, $"procurement/orders?branchId={factory.AdminBranchId}&supplierId={supplierId}");
        orders.GetProperty("items").GetArrayLength().Should().Be(1);
    }

    [Fact]
    public async Task Day_close_belongs_to_a_branch_and_closes_once_per_branch_and_date()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var date = DateOnly.FromDateTime(DateTime.Today).AddDays(-400);

        var preview = await Get(admin, $"finance/day-closes/preview?businessDate={date:yyyy-MM-dd}");
        preview.GetProperty("branchId").GetGuid().Should().Be(factory.AdminBranchId);

        var close = await Post(admin, "finance/day-closes", new { businessDate = date, countedCash = 0m });
        close.GetProperty("branchId").GetGuid().Should().Be(factory.AdminBranchId);

        using var again = await admin.PostAsJsonAsync(Api + "finance/day-closes", new { businessDate = date, countedCash = 0m });
        again.StatusCode.Should().Be(HttpStatusCode.Conflict);

        var listed = await Get(admin, $"finance/day-closes?branchId={factory.AdminBranchId}");
        listed.GetProperty("items").EnumerateArray()
            .Should().Contain(item => item.GetProperty("businessDate").GetString() == date.ToString("yyyy-MM-dd"));
    }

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
