using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace FFS.Api.IntegrationTests;

public sealed class ReportingTests(FFSApiFactory factory) : IClassFixture<FFSApiFactory>
{
    private const string Api = "/api/v1/";

    [Fact]
    public async Task Reports_honour_explicit_date_ranges_and_export_csv()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var (medicineId, sku) = await SellAsync(admin, 2);
        var today = DateOnly.FromDateTime(DateTime.Today);

        var thisWeek = await Get(admin, $"reports/movement?from={today.AddDays(-6):yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        Units(thisWeek, medicineId).Should().Be(2);

        var lastMonth = await Get(admin, $"reports/movement?from={today.AddDays(-40):yyyy-MM-dd}&to={today.AddDays(-10):yyyy-MM-dd}");
        Units(lastMonth, medicineId).Should().Be(0);

        var sales = await Get(admin, $"reports/sales?from={today.AddDays(-2):yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        sales.GetProperty("days").GetInt32().Should().Be(3);
        sales.GetProperty("daily").GetArrayLength().Should().Be(3);
        sales.GetProperty("totals").GetProperty("revenue").GetDecimal().Should().BeGreaterThan(0);

        using (var backwards = await admin.GetAsync(Api + $"reports/sales?from={today:yyyy-MM-dd}&to={today.AddDays(-1):yyyy-MM-dd}"))
        {
            backwards.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        using (var export = await admin.GetAsync(Api + "reports/export/movement?days=30"))
        {
            export.StatusCode.Should().Be(HttpStatusCode.OK);
            export.Content.Headers.ContentType?.MediaType.Should().Be("text/csv");
            var csv = await export.Content.ReadAsStringAsync();
            csv.Should().StartWith("\"Generic\"").And.Contain(sku);
        }

        using (var unknown = await admin.GetAsync(Api + "reports/export/everything?days=30"))
        {
            unknown.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }
    }

    [Fact]
    public async Task Dashboard_summarises_the_branch_and_hides_money_without_financial_access()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        await SellAsync(admin, 1);

        var summary = await Get(admin, "dashboard/summary");
        summary.GetProperty("revenue").GetProperty("revenue").GetDecimal().Should().BeGreaterThan(0);
        summary.GetProperty("previousRevenue").ValueKind.Should().Be(JsonValueKind.Object);
        summary.GetProperty("recentInvoices").GetArrayLength().Should().BeInRange(1, 5);

        using var staff = factory.CreateAuthorizedClient(factory.StaffToken);
        var limited = await Get(staff, "dashboard/summary");
        limited.GetProperty("revenue").ValueKind.Should().Be(JsonValueKind.Null);
        limited.GetProperty("previousRevenue").ValueKind.Should().Be(JsonValueKind.Null);

        using var csv = await staff.GetAsync(Api + "reports/export/sales?days=30");
        csv.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Margins_separate_prescription_from_counter_sales()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        async Task<Guid> Add(string path, object body) => (await Post(admin, path, body)).GetProperty("id").GetGuid();

        var medicineId = await Add("inventory/medicines", new
        {
            generic = "Margin medicine", form = "Tablet", schedule = "Rx", sku = $"RXM-{suffix}", unitPrice = 10m, costPrice = 4m
        });
        await Add("inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = $"RXM-{suffix}",
            expiry = DateOnly.FromDateTime(DateTime.Today).AddYears(1), quantity = 10, unitCost = 4m
        });
        var lines = new[] { new { medicineId, quantity = 3 } };
        var prescriptionId = await Add("dispensing/prescriptions", new
        {
            patientId = await Add("dispensing/patients", new { name = "Margin patient", age = 30, sex = "Female" }),
            doctorId = await Add("dispensing/doctors", new { name = "Prescriber", specialty = "General", licence = $"M-{suffix}" }),
            issuedAt = DateOnly.FromDateTime(DateTime.Today), lines
        });
        await Post(admin, $"dispensing/prescriptions/{prescriptionId}/verify", new { });
        await Post(admin, "dispensing/dispenses", new { prescriptionId, lines });

        (await Get(admin, "reports/margins?days=30")).GetProperty("segments").EnumerateArray()
            .Single(x => x.GetProperty("label").GetString() == "Prescription (Rx)")
            .GetProperty("units").GetInt32().Should().Be(3);
    }

    [Fact]
    public async Task Stock_reports_are_open_to_stock_auditors_but_money_reports_are_not()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var (medicineId, _) = await SellAsync(admin, 3);

        var allMedicines = await Get(admin, "reports/margins/medicines?days=30");
        allMedicines.EnumerateArray()
            .Single(row => row.GetProperty("medicine").GetProperty("id").GetGuid() == medicineId)
            .GetProperty("units").GetInt32().Should().Be(3);

        var suffix = Guid.NewGuid().ToString("N")[..8];
        var email = $"store-{suffix}@ffs.test";
        await Post(admin, "staff", new
        {
            name = "Store Auditor", email, phone = "+251911000099", roleCode = "StoreManager",
            branchId = factory.AdminBranchId, temporaryPassword = factory.StaffPassword
        });
        using var anonymous = factory.CreateClient();
        var session = await Post(anonymous, "auth/login", new { email, password = factory.StaffPassword, rememberMe = false });
        using var store = factory.CreateAuthorizedClient(
            session.GetProperty("session").GetProperty("accessToken").GetString()!);

        foreach (var route in new[] { "reports/expiry?days=90&atRiskDays=30", "reports/movement?days=90", "reports/recall/sold-batches" })
        {
            using var allowed = await store.GetAsync(Api + route);
            allowed.StatusCode.Should().Be(HttpStatusCode.OK, route);
        }

        foreach (var route in new[] { "reports/sales?days=30", "reports/margins?days=30", "reports/controlled", "reports/export/margins?days=30" })
        {
            using var denied = await store.GetAsync(Api + route);
            denied.StatusCode.Should().Be(HttpStatusCode.Forbidden, route);
        }

        using var export = await store.GetAsync(Api + "reports/export/expiry?days=90");
        export.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    private async Task<(Guid MedicineId, string Sku)> SellAsync(HttpClient admin, int quantity)
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var sku = $"RPT-{suffix}";
        var medicineId = (await Post(admin, "inventory/medicines", new
        {
            generic = $"Report medicine {suffix}", form = "Tablet", schedule = "OTC",
            sku, unitPrice = 10m, costPrice = 4m
        })).GetProperty("id").GetGuid();
        await Post(admin, "inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = $"RPT-LOT-{suffix}",
            expiry = DateOnly.FromDateTime(DateTime.Today).AddYears(1), quantity = 20, unitCost = 4m
        });
        await Post(admin, "billing/invoices", new
        {
            walkInName = "Report customer", lines = new[] { new { medicineId, quantity } }
        });
        return (medicineId, sku);
    }

    private static int Units(JsonElement movement, Guid medicineId) =>
        movement.EnumerateArray()
            .Single(row => row.GetProperty("medicine").GetProperty("id").GetGuid() == medicineId)
            .GetProperty("units").GetInt32();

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
