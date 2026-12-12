using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using FFS.Implementation.Interfaces.Jobs;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace FFS.Api.IntegrationTests;

/// <summary>One path through each workflow, with the refusals that protect stock, money and access.</summary>
public sealed class ModuleWorkflowTests(FFSApiFactory factory) : IClassFixture<FFSApiFactory>
{
    private const string Api = "/api/v1/";
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.Today);

    [Fact]
    public async Task A_requisition_is_fulfilled_by_moving_stock_between_branches()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var branchId = await BranchAsync(admin);
        using var store = await StaffAsync(admin, branchId, "StoreManager");
        var (medicineId, batchId) = await StockAsync(admin, 30);
        var lines = new[] { new { medicineId, quantity = 12 } };

        var requisitionId = Id(await Post(store, "branch-operations/requisitions", new { urgency = "Urgent", lines }));
        var transfer = new
        {
            fromBranchId = factory.AdminBranchId, toBranchId = branchId, carrier = "Own vehicle", requisitionId, lines
        };
        await Refused(admin, "branch-operations/transfers", transfer, "the requisition is not approved yet");
        await Post(admin, $"branch-operations/requisitions/{requisitionId}/approve", new { });

        var transferId = Id(await Post(admin, "branch-operations/transfers", transfer));
        var route = $"branch-operations/transfers/{transferId}";
        await Refused(admin, route + "/dispatch", new { }, "it is not approved yet");
        await Post(admin, route + "/approve", new { });
        (await OnHand(admin, batchId)).Should().Be(30, "approval moves nothing");

        await Post(admin, route + "/dispatch", new { });
        (await OnHand(admin, batchId)).Should().Be(18);
        await Refused(admin, route + "/decline", new { reason = "Too late" }, "the stock has already left");

        (await Post(store, route + "/receive", new { })).GetProperty("status").GetString().Should().Be("Received");
        await Refused(store, route + "/receive", new { }, "receiving twice would invent stock");

        (await Get(store, $"inventory/medicines/{medicineId}")).GetProperty("batches").EnumerateArray()
            .Sum(x => x.GetProperty("quantityOnHand").GetInt32()).Should().Be(12);
        (await Get(store, "branch-operations/requisitions")).GetProperty("items").EnumerateArray()
            .Single(x => Id(x) == requisitionId).GetProperty("status").GetString().Should().Be("Fulfilled");
    }

    [Fact]
    public async Task A_transfer_cannot_take_more_than_the_source_holds_or_be_received_by_the_sender()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        using var sender = await StaffAsync(admin, factory.AdminBranchId, "StoreManager");
        var branchId = await BranchAsync(admin);
        var (medicineId, batchId) = await StockAsync(admin, 5);
        object Request(int quantity) => new
        {
            fromBranchId = factory.AdminBranchId, toBranchId = branchId, carrier = "Courier",
            lines = new[] { new { medicineId, quantity } }
        };

        await Refused(sender, "branch-operations/transfers", Request(6), "only five units exist");

        var route = $"branch-operations/transfers/{Id(await Post(sender, "branch-operations/transfers", Request(5)))}";
        await Post(sender, route + "/approve", new { });
        await Post(sender, route + "/dispatch", new { });
        (await sender.PostAsJsonAsync(Api + route + "/receive", new { })).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await OnHand(admin, batchId)).Should().Be(0);
    }

    [Fact]
    public async Task An_insured_sale_becomes_a_claim_that_is_paid_once()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var (medicineId, _) = await StockAsync(admin, 10, price: 100m);
        var payerId = Id(await Post(admin, "billing/payers", new
        {
            name = "Payer " + NewId(), type = "Insurer", contactPerson = "Desk", phone = "0911000000",
            defaultCopay = 50m, settlementDays = 30
        }));
        var customerId = Id(await Post(admin, "billing/accounts", new
        {
            name = "Insured " + NewId(), phone = "0911000000", creditLimit = 0m
        }));
        var policyId = Id(await Post(admin, "billing/policies", new
        {
            customerId, payerId, plan = "Gold", memberId = "M-1", copay = 20m, annualLimit = 1000m,
            validUntil = Today.AddYears(1)
        }));
        await Post(admin, $"billing/policies/{policyId}/verify", new { });

        var invoice = await Post(admin, "billing/invoices", new
        {
            customerId, payerId, policyId, lines = new[] { new { medicineId, quantity = 1 } }
        });
        invoice.GetProperty("coverage").GetDecimal().Should().Be(23m, "copay is the payer's share: 20% of 115");

        var claim = (await Get(admin, $"billing/claims?payerId={payerId}")).GetProperty("items").EnumerateArray().Single();
        var route = $"billing/claims/{Id(claim)}";
        claim.GetProperty("status").GetString().Should().Be("Draft");
        await Refused(admin, route + "/settle", new { }, "nobody approved it");
        await Post(admin, route + "/submit", new { });
        await Post(admin, route + "/review", new { });
        (await Post(admin, route + "/approve", new { amount = 15m })).GetProperty("status").GetString()
            .Should().Be("Partially approved");
        (await Post(admin, route + "/settle", new { })).GetProperty("status").GetString().Should().Be("Paid");
        await Refused(admin, route + "/settle", new { }, "it is already paid");

        (await Get(admin, "billing/payments?pageSize=100")).GetProperty("items").EnumerateArray()
            .Where(x => x.GetProperty("claimNumber").GetString() == claim.GetProperty("number").GetString())
            .Sum(x => x.GetProperty("amount").GetDecimal()).Should().Be(15m);
    }

    [Fact]
    public async Task A_recall_finds_shelves_patients_and_returns_then_stops_the_batch()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var batchNo = "RECALL/" + NewId();
        var (medicineId, batchId) = await StockAsync(admin, 20, schedule: "Rx", batchNo: batchNo);
        var patientId = await DispenseAsync(admin, medicineId, 5);

        object Return(int quantity, string disposition) => new
        {
            patientId, medicineId, batchId, quantity, reason = "Wrong item dispensed", disposition, refundMethod = "Cash"
        };
        await Refused(admin, "dispensing/returns", Return(6, "Restock"), "only five were dispensed");
        await Post(admin, "dispensing/returns", Return(2, "Restock"));
        (await OnHand(admin, batchId)).Should().Be(17);
        await Post(admin, "dispensing/returns", Return(1, "Destroy"));
        (await OnHand(admin, batchId)).Should().Be(17, "destroyed units never go back to the shelf");
        await Refused(admin, "dispensing/returns", Return(3, "Restock"), "two are left with the patient");

        var route = "reports/recall/" + Uri.EscapeDataString(batchNo);
        var recall = await Get(admin, route);
        recall.GetProperty("shelfUnits").GetInt32().Should().Be(17);
        recall.GetProperty("dispensedUnits").GetInt32().Should().Be(5);
        recall.GetProperty("returnedUnits").GetInt32().Should().Be(3);
        recall.GetProperty("customers")[0].GetProperty("patient").GetProperty("id").GetGuid().Should().Be(patientId);

        await Post(admin, route + "/quarantine", new { });
        (await Get(admin, $"inventory/batches/{batchId}")).GetProperty("quarantined").GetBoolean().Should().BeTrue();
        var (prescriptionId, lines) = await PrescribeAsync(admin, medicineId, 1);
        await Refused(admin, "dispensing/dispenses", new { prescriptionId, lines }, "the only batch is quarantined");
    }

    [Fact]
    public async Task A_credited_supplier_return_lowers_what_is_owed()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var name = "Payable " + NewId();
        var (medicineId, _) = await StockAsync(admin, 1);
        var supplierId = Id(await Post(admin, "procurement/suppliers", new
        {
            name, terms = "Net 30", paymentMethod = "Bank transfer", creditLimit = 1000m
        }));
        var orderId = Id(await Post(admin, "procurement/orders", new
        {
            supplierId, expectedAt = Today.AddDays(1), lines = new[] { new { medicineId, orderedQty = 10, unitCost = 4m } }
        }));
        await Post(admin, $"procurement/orders/{orderId}/send", new { });
        object Receipt(int quantity) => new
        {
            purchaseOrderId = orderId, branchId = factory.AdminBranchId,
            lines = new[] { new { medicineId, batchNo = name, expiry = Today.AddYears(1), quantity, unitCost = 4m } }
        };
        await Post(admin, "procurement/receipts", Receipt(6));
        (await Get(admin, $"procurement/orders/{orderId}")).GetProperty("status").GetString().Should().Be("partial");
        await Refused(admin, "procurement/receipts", Receipt(5), "four are outstanding");
        await Post(admin, "procurement/receipts", Receipt(4));
        (await Get(admin, $"procurement/orders/{orderId}")).GetProperty("status").GetString().Should().Be("received");

        var batchId = (await Get(admin, $"inventory/medicines/{medicineId}")).GetProperty("batches").EnumerateArray()
            .First(x => x.GetProperty("batchNo").GetString() == name).GetProperty("id").GetGuid();
        var route = $"procurement/returns/{Id(await Post(admin, "procurement/returns", new
        {
            supplierId, batchId, quantity = 2, reason = "Short expiry"
        }))}";
        await Post(admin, route + "/credit", new { creditNote = "CN-1" });
        await Refused(admin, route + "/credit", new { creditNote = "CN-2" }, "it is already credited");
        await Post(admin, $"finance/suppliers/{supplierId}/payments", new { amount = 10m, method = "Bank transfer" });

        var ledger = (await Get(admin, "finance/payables?search=" + Uri.EscapeDataString(name)))[0];
        ledger.GetProperty("received").GetDecimal().Should().Be(40m);
        ledger.GetProperty("credits").GetDecimal().Should().Be(8m);
        ledger.GetProperty("balance").GetDecimal().Should().Be(22m);
    }

    [Fact]
    public async Task Expenses_reach_the_day_close_and_a_reopened_day_can_be_closed_again()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        using var staff = factory.CreateAuthorizedClient(factory.StaffToken);
        var date = Today.AddDays(-300);
        var expense = new { date, category = "Rent", vendor = "Landlord", amount = 75m, method = "Cash" };

        (await staff.PostAsJsonAsync(Api + "finance/expenses", expense)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        await Post(admin, "finance/expenses", expense);
        await Refused(admin, "finance/expenses", expense with { date = Today.AddDays(2) }, "it is in the future");

        var close = await Post(admin, "finance/day-closes", new { businessDate = date, countedCash = 0m });
        close.GetProperty("snapshot").GetProperty("expensesCash").GetDecimal().Should().Be(75m);

        var route = $"finance/day-closes/{Id(close)}/reopen";
        await Post(admin, route, new { reason = "Missed an expense" });
        await Refused(admin, route, new { reason = "Again" }, "it is already open");
        await Post(admin, "finance/expenses", expense with { amount = 25m });
        (await Post(admin, "finance/day-closes", new { businessDate = date, countedCash = 0m }))
            .GetProperty("snapshot").GetProperty("expensesCash").GetDecimal().Should().Be(100m);
    }

    [Fact]
    public async Task An_approved_count_corrects_stock_but_not_when_stock_moved_meanwhile()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var (medicineId, batchId) = await StockAsync(admin, 10);

        async Task<string> CountAsync(int counted)
        {
            var route = $"inventory/stock-counts/{Id(await Post(admin, "inventory/stock-counts", new { batchIds = new[] { batchId } }))}";
            await Post(admin, route + "/submit", new { lines = new[] { new { batchId, counted } } });
            return route;
        }

        await Post(admin, await CountAsync(8) + "/approve", new { });
        (await OnHand(admin, batchId)).Should().Be(8);
        (await Get(admin, $"inventory/medicines/{medicineId}")).GetProperty("recentAdjustments").EnumerateArray()
            .Should().ContainSingle(x => x.GetProperty("quantityDelta").GetInt32() == -2);

        var stale = await CountAsync(8);
        await Post(admin, "billing/invoices", new { walkInName = "Walk-in", lines = new[] { new { medicineId, quantity = 1 } } });
        (await admin.PostAsJsonAsync(Api + stale + "/approve", new { })).StatusCode.Should().Be(HttpStatusCode.Conflict);
        await Post(admin, stale + "/cancel", new { });
        (await OnHand(admin, batchId)).Should().Be(7);
    }

    [Fact]
    public async Task Search_finds_records_but_not_another_branchs_invoices()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        using var outsider = await StaffAsync(admin, await BranchAsync(admin), "ChiefPharmacist");
        var (medicineId, _) = await StockAsync(admin, 5);
        var sku = (await Get(admin, $"inventory/medicines/{medicineId}")).GetProperty("medicine").GetProperty("sku").GetString()!;
        var number = (await Post(admin, "billing/invoices", new
        {
            walkInName = "Search customer", lines = new[] { new { medicineId, quantity = 1 } }
        })).GetProperty("number").GetString()!;

        static int Hits(JsonElement groups) => groups.EnumerateArray().Sum(x => x.GetProperty("results").GetArrayLength());
        Hits(await Get(admin, "search?query=" + sku)).Should().BeGreaterThan(0);
        Hits(await Get(admin, "search?query=" + number)).Should().BeGreaterThan(0);
        Hits(await Get(outsider, "search?query=" + sku)).Should().BeGreaterThan(0, "the catalog is shared");
        Hits(await Get(outsider, "search?query=" + number)).Should().Be(0);
    }

    [Fact]
    public async Task Role_changes_apply_at_the_next_sign_in_and_super_admin_stays_complete()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var roles = await Get(admin, "roles");
        string[] Permissions(string code) => roles.EnumerateArray().Single(x => x.GetProperty("code").GetString() == code)
            .GetProperty("permissions").EnumerateArray().Select(x => x.GetString()!).ToArray();
        var original = Permissions("StoreManager");
        (await Get(admin, "roles/permissions")).GetArrayLength().Should().Be(Permissions("SuperAdmin").Length);

        (await Put(admin, "roles/SuperAdmin/permissions", new { permissions = original })).IsSuccessStatusCode.Should().BeFalse();
        (await Put(admin, "roles/StoreManager/permissions", new { permissions = new[] { "made.up" } }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);

        (await Put(admin, "roles/StoreManager/permissions", new { permissions = original.Append("reports.financial") }))
            .EnsureSuccessStatusCode();
        try
        {
            using var store = await StaffAsync(admin, factory.AdminBranchId, "StoreManager");
            (await store.GetAsync(Api + "finance/expenses")).StatusCode.Should().Be(HttpStatusCode.OK);
            (await Put(store, "roles/StoreManager/permissions", new { permissions = original }))
                .StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }
        finally
        {
            (await Put(admin, "roles/StoreManager/permissions", new { permissions = original })).EnsureSuccessStatusCode();
        }

        using var later = await StaffAsync(admin, factory.AdminBranchId, "StoreManager");
        (await later.GetAsync(Api + "finance/expenses")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        using var export = await admin.GetAsync(Api + "audit/export");
        (await export.Content.ReadAsStringAsync()).Should().Contain("Role permissions updated");
    }

    [Fact]
    public async Task A_reset_link_works_once_and_signs_out_other_devices()
    {
        await factory.PrepareAsync();
        var email = new JobsTests.FakeEmail();
        using var host = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Email:PublicOrigin", "https://pharmacy.example");
            builder.UseSetting("Email:SmtpHost", "smtp.example");
            builder.UseSetting("Email:FromAddress", "ffs@pharmacy.example");
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<IEmailSender>();
                services.AddSingleton<IEmailSender>(email);
            });
        });
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        using var guest = host.CreateClient();
        var address = $"reset-{NewId()}@ffs.test";
        await Post(admin, "staff", Staff(address, factory.AdminBranchId, "StoreManager"));
        var session = (await Post(guest, "auth/login", Login(address, factory.StaffPassword))).GetProperty("session");

        var unknown = await guest.PostAsJsonAsync(Api + "auth/password-reset/request", new { email = "nobody@ffs.test" });
        var known = await guest.PostAsJsonAsync(Api + "auth/password-reset/request", new { email = address });
        known.StatusCode.Should().Be(HttpStatusCode.OK);
        unknown.StatusCode.Should().Be(known.StatusCode, "the answer must not reveal who has an account");
        for (var wait = 0; wait < 100 && email.Sent.Count == 0; wait++) await Task.Delay(50);
        var message = email.Sent.Should().ContainSingle().Subject;
        message.To.Should().Be(address);
        var token = Uri.UnescapeDataString(Regex.Match(message.Body, @"/reset-password#(\S+)").Groups[1].Value);

        Task<HttpResponseMessage> Confirm() => guest.PostAsJsonAsync(
            Api + "auth/password-reset/confirm", new { token, newPassword = "Changed@12345" });
        (await Confirm()).StatusCode.Should().Be(HttpStatusCode.OK);
        (await Confirm()).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await guest.PostAsJsonAsync(Api + "auth/refresh", new { refreshToken = session.GetProperty("refreshToken").GetString() }))
            .StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await guest.PostAsJsonAsync(Api + "auth/login", Login(address, factory.StaffPassword)))
            .StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await guest.PostAsJsonAsync(Api + "auth/login", Login(address, "Changed@12345")))
            .StatusCode.Should().Be(HttpStatusCode.OK);
    }

    private static string NewId() => Guid.NewGuid().ToString("N")[..8];

    private static Guid Id(JsonElement item) => item.GetProperty("id").GetGuid();

    private static object Login(string email, string password) => new { email, password, rememberMe = false };

    private object Staff(string email, Guid branchId, string roleCode) => new
    {
        name = "Workflow staff", email, phone = "+251911000077", roleCode, branchId, temporaryPassword = factory.StaffPassword
    };

    private static async Task<Guid> BranchAsync(HttpClient admin) => Id(await Post(admin, "branches", new
    {
        name = "Branch " + NewId(), code = "W" + NewId()[..6].ToUpperInvariant(), kind = "branch", state = "active"
    }));

    private async Task<HttpClient> StaffAsync(HttpClient admin, Guid branchId, string roleCode)
    {
        var email = $"flow-{NewId()}@ffs.test";
        await Post(admin, "staff", Staff(email, branchId, roleCode));
        using var guest = factory.CreateClient();
        var session = (await Post(guest, "auth/login", Login(email, factory.StaffPassword))).GetProperty("session");
        return factory.CreateAuthorizedClient(session.GetProperty("accessToken").GetString()!);
    }

    private async Task<(Guid MedicineId, Guid BatchId)> StockAsync(
        HttpClient admin, int quantity, decimal price = 10m, string schedule = "OTC", string? batchNo = null)
    {
        var id = NewId();
        var medicineId = Id(await Post(admin, "inventory/medicines", new
        {
            generic = $"Workflow {id}", form = "Tablet", schedule, sku = $"FLOW-{id}", unitPrice = price, costPrice = 4m
        }));
        return (medicineId, Id(await Post(admin, "inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = batchNo ?? $"FLOW-{id}",
            expiry = Today.AddYears(1), quantity, unitCost = 4m
        })));
    }

    private static async Task<(Guid PrescriptionId, object Lines)> PrescribeAsync(
        HttpClient admin, Guid medicineId, int quantity, Guid? patientId = null)
    {
        var lines = new[] { new { medicineId, quantity } };
        patientId ??= Id(await Post(admin, "dispensing/patients", new { name = "Flow patient " + NewId(), age = 30, sex = "Female" }));
        var doctorId = Id(await Post(admin, "dispensing/doctors", new { name = "Prescriber", specialty = "General", licence = "F-" + NewId() }));
        var prescriptionId = Id(await Post(admin, "dispensing/prescriptions", new { patientId, doctorId, issuedAt = Today, lines }));
        await Post(admin, $"dispensing/prescriptions/{prescriptionId}/verify", new { });
        return (prescriptionId, lines);
    }

    private static async Task<Guid> DispenseAsync(HttpClient admin, Guid medicineId, int quantity)
    {
        var patientId = Id(await Post(admin, "dispensing/patients", new { name = "Flow patient " + NewId(), age = 30, sex = "Female" }));
        var (prescriptionId, lines) = await PrescribeAsync(admin, medicineId, quantity, patientId);
        await Post(admin, "dispensing/dispenses", new { prescriptionId, lines });
        return patientId;
    }

    private static async Task<int> OnHand(HttpClient client, Guid batchId) =>
        (await Get(client, $"inventory/batches/{batchId}")).GetProperty("quantityOnHand").GetInt32();

    private static async Task Refused(HttpClient client, string route, object body, string because)
    {
        using var response = await client.PostAsJsonAsync(Api + route, body);
        response.StatusCode.Should().BeOneOf([HttpStatusCode.BadRequest, HttpStatusCode.Conflict],
            because + ": " + await response.Content.ReadAsStringAsync());
    }

    private static Task<HttpResponseMessage> Put(HttpClient client, string route, object body) =>
        client.PutAsJsonAsync(Api + route, body);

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
