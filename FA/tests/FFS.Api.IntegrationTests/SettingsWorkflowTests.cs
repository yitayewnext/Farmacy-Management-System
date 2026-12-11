using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace FFS.Api.IntegrationTests;

public sealed class SettingsWorkflowTests(FFSApiFactory factory) : IClassFixture<FFSApiFactory>
{
    private const string Api = "/api/v1/";

    [Fact]
    public async Task Workspace_and_personal_settings_persist_with_their_respective_permissions()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        using var staff = factory.CreateAuthorizedClient(factory.StaffToken);
        var pharmacy = new
        {
            legalName = "Settings Pharmacy PLC",
            tradingName = "Settings Pharmacy",
            tin = "1234567890",
            licenseNumber = "SET-001",
            licenseExpiresAt = new DateOnly(2030, 4, 30)
        };

        using (var forbidden = await staff.PutAsJsonAsync(Api + "settings/pharmacy", pharmacy))
        {
            forbidden.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }
        await Data(await admin.PutAsJsonAsync(Api + "settings/pharmacy", pharmacy));
        var loaded = (await Data(await staff.GetAsync(Api + "settings"))).GetProperty("pharmacy");
        loaded.GetProperty("tradingName").GetString().Should().Be(pharmacy.tradingName);
        loaded.GetProperty("licenseExpiresAt").GetString().Should().Be("2030-04-30");

        var profile = new { name = "Settings Staff", email = "settings-staff@example.test", phone = "0911000000" };
        await Data(await staff.PutAsJsonAsync(Api + "settings/profile", profile));
        var current = await Data(await staff.GetAsync(Api + "auth/me"));
        current.GetProperty("name").GetString().Should().Be(profile.name);
        current.GetProperty("email").GetString().Should().Be(profile.email);
        current.GetProperty("phone").GetString().Should().Be(profile.phone);

        var preferences = new
        {
            lowStock = false, expiry = false, transfers = false, claims = false,
            requisitions = true, dailySummary = false, weeklyReport = false, sessionTimeoutMinutes = 60
        };
        await Data(await staff.PutAsJsonAsync(Api + "settings/preferences", preferences));
        var staffPrefs = await Data(await staff.GetAsync(Api + "settings/preferences"));
        var adminPrefs = await Data(await admin.GetAsync(Api + "settings/preferences"));
        staffPrefs.GetProperty("sessionTimeoutMinutes").GetInt32().Should().Be(60);
        staffPrefs.GetProperty("requisitions").GetBoolean().Should().BeTrue();
        adminPrefs.GetProperty("sessionTimeoutMinutes").GetInt32().Should().Be(30);
        adminPrefs.GetProperty("requisitions").GetBoolean().Should().BeFalse();
    }

    [Fact]
    public async Task Billing_uses_finance_settings_and_the_inbox_uses_saved_summary_preferences()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var finance = new
        {
            vatRate = 12.5m, currency = "ETB", rounding = "1",
            invoicePrefix = "BILL", invoiceNext = 31, receiptPrefix = "TILL/", receiptNext = 53,
            receiptFooter = "Settings workflow receipt"
        };
        await Data(await admin.PutAsJsonAsync(Api + "settings/finance", finance));

        var medicine = await Post(admin, "inventory/medicines", new
        {
            generic = "Settings test medicine", form = "Tablet", schedule = "OTC",
            sku = "SETTINGS-TEST", unitPrice = 10.10m, costPrice = 4m
        });
        var medicineId = medicine.GetProperty("id").GetGuid();
        var today = DateOnly.FromDateTime(DateTime.Today);
        await Post(admin, "inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = "SETTINGS-LOT",
            expiry = today.AddYears(1), quantity = 12, unitCost = 4m
        });

        var lines = new[] { new { medicineId, quantity = 1 } };
        var invoice = await Post(admin, "billing/invoices", new
        {
            walkInName = "Settings customer", issuedAt = today.AddDays(-1), lines
        });
        invoice.GetProperty("number").GetString().Should().Be("BILL-0031");
        invoice.GetProperty("tax").GetDecimal().Should().Be(1.26m);
        invoice.GetProperty("patientDue").GetDecimal().Should().Be(11m);
        var invoiceId = invoice.GetProperty("id").GetGuid();
        var receipt = await Post(admin, $"billing/invoices/{invoiceId}/payments", new { amount = 11m, method = "Cash" });
        receipt.GetProperty("number").GetString().Should().Be("TILL/0053");

        var saved = (await Data(await admin.GetAsync(Api + "settings"))).GetProperty("finance");
        saved.GetProperty("invoiceNext").GetInt32().Should().Be(32);
        saved.GetProperty("receiptNext").GetInt32().Should().Be(54);
        using var rewind = await admin.PutAsJsonAsync(Api + "settings/finance", finance);
        rewind.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var inbox = await Data(await admin.GetAsync(Api + "notifications"));
        inbox.GetProperty("counts").GetProperty("summary").GetInt32().Should().Be(1);
        inbox.GetProperty("items").EnumerateArray().Should().Contain(item =>
            item.GetProperty("title").GetString() == "Daily sales and dispensing summary");

        await Data(await admin.PutAsJsonAsync(Api + "settings/preferences", new { dailySummary = false }));
        inbox = await Data(await admin.GetAsync(Api + "notifications"));
        inbox.GetProperty("counts").GetProperty("summary").GetInt32().Should().Be(0);
    }

    [Fact]
    public async Task Walk_in_sales_reject_prescription_only_medicines()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var medicine = await Post(admin, "inventory/medicines", new
        {
            generic = "Walk-in Rx medicine", form = "Tablet", schedule = "Rx",
            sku = "WALKIN-RX", unitPrice = 10m, costPrice = 4m
        });
        var medicineId = medicine.GetProperty("id").GetGuid();
        await Post(admin, "inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = "WALKIN-RX-LOT",
            expiry = DateOnly.FromDateTime(DateTime.Today).AddYears(1), quantity = 5, unitCost = 4m
        });

        using var response = await admin.PostAsJsonAsync(Api + "billing/invoices", new
        {
            walkInName = "Walk-in customer", lines = new[] { new { medicineId, quantity = 1 } }
        });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).Should().Contain("Prescription-only");
    }

    [Fact]
    public async Task Controlled_register_requires_controlled_oversight()
    {
        await factory.PrepareAsync();
        using var staff = factory.CreateAuthorizedClient(factory.StaffToken);
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);

        using var forbidden = await staff.GetAsync(Api + "dispensing/controlled-entries");
        forbidden.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        await Data(await admin.GetAsync(Api + "dispensing/controlled-entries"));
    }

    private static async Task<JsonElement> Post(HttpClient client, string route, object body) =>
        await Data(await client.PostAsJsonAsync(Api + route, body));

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
