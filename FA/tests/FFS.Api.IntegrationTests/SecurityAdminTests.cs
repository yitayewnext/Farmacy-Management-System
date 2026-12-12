using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using FFS.Implementation.Interfaces.Jobs;
using FFS.Infrastructure.DataContexts;
using FluentAssertions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace FFS.Api.IntegrationTests;

public sealed class SecurityAdminTests(FFSApiFactory factory) : IClassFixture<FFSApiFactory>
{
    private const string Api = "/api/v1/";
    private const string Password = "Chosen@12345";

    [Fact]
    public async Task Invited_staff_choose_their_own_password_and_each_link_works_once()
    {
        await factory.PrepareAsync();
        var email = new JobsTests.FakeEmail();
        using var host = EmailHost(email);
        using var admin = Client(host, factory.AdminToken);
        using var guest = host.CreateClient();
        var address = NewAddress();

        var created = await Data(await admin.PostAsJsonAsync(Api + "staff", NewStaff(address)));
        created.GetProperty("temporaryPassword").ValueKind.Should().Be(JsonValueKind.Null);
        created.GetProperty("invitationSent").GetBoolean().Should().BeTrue();
        created.GetProperty("staff").GetProperty("status").GetString().Should().Be("Invited");
        var id = created.GetProperty("staff").GetProperty("id").GetGuid();
        var first = Token(email);

        (await LoginAsync(guest, address, Password)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await admin.PostAsJsonAsync(Api + $"staff/{id}/status", new { status = "Active" }))
            .IsSuccessStatusCode.Should().BeFalse("nobody knows a password for this account yet");

        email.FailFor = address;
        var failed = await Data(await admin.PostAsync(Api + $"staff/{id}/invitation", null));
        failed.GetProperty("invitationSent").GetBoolean().Should().BeFalse();
        email.FailFor = null;
        await Data(await admin.PostAsync(Api + $"staff/{id}/invitation", null));
        var second = Token(email);

        (await ActivateAsync(guest, first)).StatusCode.Should().Be(HttpStatusCode.BadRequest, "a newer link replaced it");
        (await ActivateAsync(guest, second)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await ActivateAsync(guest, second)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await LoginAsync(guest, address, Password)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await admin.PostAsync(Api + $"staff/{id}/invitation", null)).IsSuccessStatusCode.Should().BeFalse();
    }

    [Fact]
    public async Task Expired_redirected_and_suspended_invitations_cannot_open_the_account()
    {
        await factory.PrepareAsync();
        var email = new JobsTests.FakeEmail();
        using var host = EmailHost(email);
        using var admin = Client(host, factory.AdminToken);
        using var guest = host.CreateClient();

        async Task<(Guid Id, string Token)> InviteAsync()
        {
            var created = await Data(await admin.PostAsJsonAsync(Api + "staff", NewStaff(NewAddress())));
            return (created.GetProperty("staff").GetProperty("id").GetGuid(), Token(email));
        }

        var expired = await InviteAsync();
        await using (var scope = host.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<FFSDbContext>().Users.Where(x => x.Id == expired.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(
                    x => x.ActivationTokenExpiresAt, DateTimeOffset.UtcNow.AddMinutes(-1)));
        }
        (await ActivateAsync(guest, expired.Token)).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var moved = await InviteAsync();
        await Data(await admin.PutAsJsonAsync(Api + $"staff/{moved.Id}", NewStaff(NewAddress())));
        (await ActivateAsync(guest, moved.Token)).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var suspended = await InviteAsync();
        await Data(await admin.PostAsJsonAsync(Api + $"staff/{suspended.Id}/status", new { status = "Suspended" }));
        (await ActivateAsync(guest, suspended.Token)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var lifted = await Data(await admin.PostAsJsonAsync(
            Api + $"staff/{suspended.Id}/status", new { status = "Active" }));
        lifted.GetProperty("status").GetString().Should().Be("Invited", "there is still no password");
    }

    [Fact]
    public async Task Login_history_shows_failures_and_only_managers_see_other_people()
    {
        await factory.PrepareAsync();
        using var guest = factory.CreateClient();
        using var staff = factory.CreateAuthorizedClient(factory.StaffToken);
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);

        (await LoginAsync(guest, factory.StaffEmail, "not-the-password")).StatusCode
            .Should().Be(HttpStatusCode.Unauthorized);
        var mine = (await Data(await staff.GetAsync(Api + "auth/me/login-events"))).GetProperty("items");
        mine[0].GetProperty("succeeded").GetBoolean().Should().BeFalse();
        mine[0].GetProperty("failureReason").GetString().Should().Be("Bad password");
        mine.EnumerateArray().Should().Contain(x => x.GetProperty("succeeded").GetBoolean());

        var staffId = (await Data(await staff.GetAsync(Api + "auth/me"))).GetProperty("id").GetGuid();
        var adminId = (await Data(await admin.GetAsync(Api + "auth/me"))).GetProperty("id").GetGuid();
        (await Data(await admin.GetAsync(Api + $"staff/{staffId}/login-events")))
            .GetProperty("items").GetArrayLength().Should().Be(mine.GetArrayLength());
        (await staff.GetAsync(Api + $"staff/{adminId}/login-events")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Theory]
    [InlineData("172.18.0.0/16", "203.0.113.7")]
    [InlineData(null, "172.18.0.3")]
    public async Task Client_address_comes_from_the_proxy_only_when_it_is_trusted(string? network, string expected)
    {
        await factory.PrepareAsync();
        using var host = factory.WithWebHostBuilder(builder =>
        {
            if (network is not null) builder.UseSetting("ReverseProxy:Networks:0", network);
            builder.ConfigureTestServices(services => services.AddSingleton<IStartupFilter, FromProxy>());
        });
        using var staff = Client(host, factory.StaffToken);
        staff.DefaultRequestHeaders.Add("X-Forwarded-For", "198.51.100.1, 203.0.113.7");

        (await LoginAsync(staff, factory.StaffEmail, factory.StaffPassword)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await Data(await staff.GetAsync(Api + "auth/me/login-events"))).GetProperty("items")[0]
            .GetProperty("ipAddress").GetString().Should().Be(expected);
    }

    private sealed class FromProxy : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, following) =>
            {
                context.Connection.RemoteIpAddress = IPAddress.Parse("172.18.0.3");
                return following(context);
            });
            next(app);
        };
    }

    [Fact]
    public async Task Files_are_visible_to_the_uploader_and_to_the_branch_that_uses_them()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        using var uploader = factory.CreateAuthorizedClient(factory.StaffToken);
        var otherBranch = (await Data(await admin.PostAsJsonAsync(Api + "branches", new
        {
            code = $"F{Guid.NewGuid():N}"[..8], name = "File branch", kind = "Branch", city = "Adama",
            address = "Main road", phone = "+251911000022", hours = "08:00-20:00"
        }))).GetProperty("id").GetGuid();
        using var colleague = await StaffClientAsync(admin, factory.AdminBranchId);
        using var outsider = await StaffClientAsync(admin, otherBranch);

        var fileId = await UploadAsync(uploader);
        async Task<HttpStatusCode> OpenAsync(HttpClient client) =>
            (await client.GetAsync(Api + $"files/{fileId}/content")).StatusCode;
        async Task<bool> ListsAsync(HttpClient client) =>
            (await Data(await client.GetAsync(Api + "files?pageSize=100"))).GetProperty("items").EnumerateArray()
                .Any(x => x.GetProperty("id").GetGuid() == fileId);

        (await OpenAsync(uploader)).Should().Be(HttpStatusCode.OK);
        (await OpenAsync(admin)).Should().Be(HttpStatusCode.OK);
        (await OpenAsync(colleague)).Should().Be(HttpStatusCode.NotFound);
        (await ListsAsync(colleague)).Should().BeFalse();

        var prescription = await PrescriptionAsync(admin, uploader, fileId);
        (await outsider.PostAsJsonAsync(Api + "dispensing/prescriptions", prescription.Request)).StatusCode
            .Should().Be(HttpStatusCode.BadRequest, "attaching a stranger's file must not be a way to read it");

        (await OpenAsync(colleague)).Should().Be(HttpStatusCode.OK);
        (await ListsAsync(colleague)).Should().BeTrue();
        (await OpenAsync(outsider)).Should().Be(HttpStatusCode.NotFound);
        (await ListsAsync(outsider)).Should().BeFalse();

        (await uploader.DeleteAsync(Api + $"files/{fileId}")).IsSuccessStatusCode.Should().BeFalse("it is in use");
        (await OpenAsync(uploader)).Should().Be(HttpStatusCode.OK, "a refused delete must keep the content");

        var spare = await UploadAsync(uploader);
        (await colleague.DeleteAsync(Api + $"files/{spare}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await uploader.DeleteAsync(Api + $"files/{spare}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task A_backup_restores_every_record_into_a_new_workspace()
    {
        await factory.PrepareAsync();
        using var source = factory.CreateAuthorizedClient(factory.AdminToken);
        using var sourceStaff = factory.CreateAuthorizedClient(factory.StaffToken);
        await PrescriptionAsync(source, sourceStaff, await UploadAsync(sourceStaff), dispense: true);
        var exported = await source.GetByteArrayAsync(Api + "backup/export");
        var text = Encoding.UTF8.GetString(exported);
        text.Should().NotContain("PasswordHash").And.NotContain("TwoFactorSecret").And.NotContain("SecurityStamp");

        (await RestoreAsync(source, exported)).IsSuccessStatusCode.Should().BeFalse("the workspace has data");
        (await RestoreAsync(sourceStaff, exported)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        await using var target = new FFSApiFactory();
        await target.PrepareAsync();
        await using (var scope = target.Services.CreateAsyncScope())
        {
            // The factory adds a cashier; a workspace fresh from setup has only the administrator.
            await scope.ServiceProvider.GetRequiredService<FFSDbContext>().Users
                .Where(x => x.Email == target.StaffEmail).ExecuteDeleteAsync();
        }
        using var admin = target.CreateAuthorizedClient(target.AdminToken);

        (await RestoreAsync(admin, "not json"u8.ToArray())).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await RestoreAsync(admin, Edit(exported, root => root["Version"] = 1))).StatusCode
            .Should().Be(HttpStatusCode.BadRequest);
        (await RestoreAsync(admin, Edit(exported, root => Records(root, "Patient").Clear()))).StatusCode
            .Should().Be(HttpStatusCode.BadRequest);
        (await RestoreAsync(admin, Edit(exported, root =>
        {
            foreach (var user in Records(root, "AppUser")) user!["Email"] = $"x{user["Email"]}";
        }))).StatusCode.Should().Be(HttpStatusCode.BadRequest, "nobody could sign in afterwards");
        (await RestoreAsync(admin, Edit(exported, root =>
            Records(root, "Batch")[0]!["MedicineId"] = Guid.NewGuid().ToString()))).StatusCode
            .Should().Be(HttpStatusCode.BadRequest, "a batch without its medicine is not valid");
        (await admin.GetAsync(Api + "auth/me")).StatusCode.Should().Be(HttpStatusCode.OK, "failed restores change nothing");

        var result = await Data(await RestoreAsync(admin, exported));
        result.GetProperty("filesToCopy").GetInt32().Should().BeGreaterThan(0);
        result.GetProperty("staffToInvite").GetInt32().Should().BeGreaterThan(0);

        using var guest = target.CreateClient();
        using var login = await LoginAsync(guest, target.AdminEmail, target.AdminPassword);
        var token = (await Data(login)).GetProperty("session").GetProperty("accessToken").GetString()!;
        using var restored = target.CreateAuthorizedClient(token);

        var before = JsonNode.Parse(exported)!;
        var after = JsonNode.Parse(await restored.GetByteArrayAsync(Api + "backup/export"))!;
        var tables = before["Sections"]!.AsArray().Select(x => x!["Label"]!.GetValue<string>()).ToList();
        tables.Should().Contain(["DispenseLine", "InvoiceStockAllocation", "DocumentSequence", "Notification"]);
        foreach (var table in tables.Except(["AuditEntry", "AppUser"]))
        {
            Sorted(after, table).Should().Equal(Sorted(before, table), "{0} must survive unchanged", table);
        }
        Records(after, "AppUser").Count.Should().Be(Records(before, "AppUser").Count);
        Sorted(after, "AuditEntry").Should().Contain(Sorted(before, "AuditEntry"));

        var cashier = Records(after, "AppUser").Single(x => x!["Email"]!.GetValue<string>() == factory.StaffEmail)!;
        cashier["Status"]!.GetValue<string>().Should().Be("Invited");
        var invited = await Data(await restored.PostAsync(Api + $"staff/{cashier["Id"]}/invitation", null));
        using var staffLogin = await LoginAsync(
            guest, factory.StaffEmail, invited.GetProperty("temporaryPassword").GetString()!);
        staffLogin.StatusCode.Should().Be(HttpStatusCode.OK);

        (await RestoreAsync(restored, exported)).IsSuccessStatusCode.Should().BeFalse("a restore runs once");
    }

    private WebApplicationFactory<Program> EmailHost(JobsTests.FakeEmail email) =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Email:PublicOrigin", "https://pharmacy.example");
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<IEmailSender>();
                services.AddSingleton<IEmailSender>(email);
            });
        });

    private static HttpClient Client(WebApplicationFactory<Program> host, string token)
    {
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", token);
        return client;
    }

    private static string NewAddress() => $"{Guid.NewGuid():N}@addispharma.test";

    private object NewStaff(string email, Guid? branchId = null, string? temporaryPassword = null) => new
    {
        name = "Hana Alemu", email, phone = "+251911000033", roleCode = "DispensingPharmacist",
        branchId = branchId ?? factory.AdminBranchId, temporaryPassword
    };

    private static string Token(JobsTests.FakeEmail email) => Uri.UnescapeDataString(
        Regex.Match(email.Sent[^1].Body, @"https://pharmacy\.example/activate#(\S+)").Groups[1].Value);

    private static Task<HttpResponseMessage> ActivateAsync(HttpClient client, string token) =>
        client.PostAsJsonAsync(Api + "auth/activation", new { token, newPassword = Password });

    private static Task<HttpResponseMessage> LoginAsync(HttpClient client, string email, string password) =>
        client.PostAsJsonAsync(Api + "auth/login", new { email, password, rememberMe = false });

    private async Task<HttpClient> StaffClientAsync(HttpClient admin, Guid branchId)
    {
        var address = NewAddress();
        await Data(await admin.PostAsJsonAsync(Api + "staff", NewStaff(address, branchId, Password)));
        using var guest = factory.CreateClient();
        var session = (await Data(await LoginAsync(guest, address, Password))).GetProperty("session");
        return factory.CreateAuthorizedClient(session.GetProperty("accessToken").GetString()!);
    }

    private static async Task<Guid> UploadAsync(HttpClient client)
    {
        using var content = new ByteArrayContent("%PDF-1.4 test"u8.ToArray());
        content.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        using var form = new MultipartFormDataContent { { content, "file", "prescription.pdf" } };
        return (await Data(await client.PostAsync(Api + "files", form))).GetProperty("id").GetGuid();
    }

    private static async Task<HttpResponseMessage> RestoreAsync(HttpClient client, byte[] file)
    {
        using var content = new ByteArrayContent(file);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        using var form = new MultipartFormDataContent { { content, "file", "backup.json" } };
        return await client.PostAsync(Api + "backup/restore", form);
    }

    private async Task<(Guid Id, object Request)> PrescriptionAsync(
        HttpClient admin, HttpClient pharmacist, Guid attachmentId, bool dispense = false)
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var medicineId = (await Data(await admin.PostAsJsonAsync(Api + "inventory/medicines", new
        {
            generic = $"Security medicine {suffix}", form = "Tablet", schedule = "Rx",
            sku = $"SEC-{suffix}", unitPrice = 10m, costPrice = 4m
        }))).GetProperty("id").GetGuid();
        await Data(await admin.PostAsJsonAsync(Api + "inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = $"SEC-{suffix}",
            expiry = DateOnly.FromDateTime(DateTime.Today).AddYears(1), quantity = 20, unitCost = 4m
        }));
        var doctorId = (await Data(await pharmacist.PostAsJsonAsync(Api + "dispensing/doctors", new
        {
            name = "Test prescriber", specialty = "General practice", licence = $"LIC-{suffix}"
        }))).GetProperty("id").GetGuid();
        var patientId = (await Data(await pharmacist.PostAsJsonAsync(Api + "dispensing/patients", new
        {
            name = "Test patient", age = 35, sex = "Female"
        }))).GetProperty("id").GetGuid();

        var lines = new[] { new { medicineId, quantity = 2 } };
        var request = new
        {
            patientId, doctorId, issuedAt = DateOnly.FromDateTime(DateTime.Today), attachmentId, lines
        };
        var id = (await Data(await pharmacist.PostAsJsonAsync(Api + "dispensing/prescriptions", request)))
            .GetProperty("id").GetGuid();
        if (dispense)
        {
            await Data(await pharmacist.PostAsJsonAsync(Api + $"dispensing/prescriptions/{id}/verify", new { }));
            await Data(await pharmacist.PostAsJsonAsync(
                Api + "dispensing/dispenses", new { prescriptionId = id, lines }));
        }

        return (id, request);
    }

    private static byte[] Edit(byte[] file, Action<JsonNode> change)
    {
        var root = JsonNode.Parse(file)!;
        change(root);
        return Encoding.UTF8.GetBytes(root.ToJsonString());
    }

    private static JsonArray Records(JsonNode root, string table) =>
        root["Sections"]!.AsArray().Single(x => x!["Label"]!.GetValue<string>() == table)!["Records"]!.AsArray();

    private static List<string> Sorted(JsonNode root, string table) =>
        Records(root, table).Select(x =>
        {
            var row = x!.DeepClone().AsObject();
            // Each export records when it ran.
            if (table == "OrganizationSettings")
            {
                foreach (var name in new[] { "LastBackupAt", "UpdatedAt", "UpdatedByUserId", "Version" }) row.Remove(name);
            }
            return row.ToJsonString();
        }).Order(StringComparer.Ordinal).ToList();

    private static async Task<JsonElement> Data(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue(
            "{0} returned {1}: {2}", response.RequestMessage?.RequestUri, response.StatusCode, body);
        using var json = JsonDocument.Parse(body);
        return json.RootElement.GetProperty("data").Clone();
    }
}
