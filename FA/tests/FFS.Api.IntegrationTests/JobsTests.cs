using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FFS.Implementation.Interfaces.Jobs;
using FFS.Infrastructure.DataContexts;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Constants;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace FFS.Api.IntegrationTests;

public sealed class JobsTests(FFSApiFactory factory) : IClassFixture<FFSApiFactory>
{
    private const string Api = "/api/v1/";

    [Fact]
    public async Task Scan_records_each_alert_once_and_resolves_it_when_stock_returns()
    {
        await factory.PrepareAsync();
        using var host = Host(new FakeEmail());
        using var admin = Client(host);
        var medicineId = await LowStockMedicineAsync(admin);
        var key = $"low-stock:{medicineId}:{factory.AdminBranchId}";

        await RunAsync(admin, JobNames.AlertScan);
        var first = (await ReadAsync(host, db => db.Notifications.SingleAsync(x => x.Key == key)));
        first.ResolvedAt.Should().BeNull();

        await RunAsync(admin, JobNames.AlertScan);
        var again = await ReadAsync(host, db => db.Notifications.SingleAsync(x => x.Key == key));
        again.RaisedAt.Should().Be(first.RaisedAt, "an alert that is still open is not news");

        await Data(await admin.PostAsJsonAsync(Api + "inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = $"JOB-{medicineId:N}"[..20],
            expiry = DateOnly.FromDateTime(DateTime.Today).AddYears(1), quantity = 500, unitCost = 4m
        }));
        await RunAsync(admin, JobNames.AlertScan);
        (await ReadAsync(host, db => db.Notifications.SingleAsync(x => x.Key == key)))
            .ResolvedAt.Should().NotBeNull();
    }

    [Fact]
    public async Task Due_jobs_run_once_per_period_and_a_retry_never_emails_the_same_person_twice()
    {
        await factory.PrepareAsync();
        var email = new FakeEmail { FailFor = factory.AdminEmail };
        using var host = Host(email);
        using var admin = Client(host);
        var medicineId = await LowStockMedicineAsync(admin);
        await SellAsync(admin);
        // Yesterday's takings are what the summary reports, so backdate this sale.
        await using (var scope = host.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<FFSDbContext>();
            await db.Invoices.ExecuteUpdateAsync(set =>
                set.SetProperty(x => x.IssuedAt, DateOnly.FromDateTime(DateTime.Now).AddDays(-1)));
        }

        await RunDueAsync(host);
        email.Sent.Should().ContainSingle(x => x.To == factory.StaffEmail)
            .Which.Body.Should().Contain("units sold").And.NotContain("New stock alerts",
                "counter staff do not manage stock");
        email.Sent.Should().NotContain(x => x.To == factory.AdminEmail);

        var failed = await Data(await admin.GetAsync(Api + "notifications"));
        failed.GetProperty("items").EnumerateArray()
            .Should().Contain(x => x.GetProperty("kind").GetString() == "system");

        await RunDueAsync(host);
        email.Sent.Should().HaveCount(1, "the failed job waits before retrying");

        email.FailFor = null;
        var retried = await RunAsync(admin, JobNames.DailySummary);
        retried.GetProperty("lastStatus").GetString().Should().Be("succeeded");
        email.Sent.Count(x => x.To == factory.StaffEmail).Should().Be(1);
        email.Sent.Should().ContainSingle(x => x.To == factory.AdminEmail)
            .Which.Body.Should().Contain("New stock alerts");
        medicineId.Should().NotBeEmpty();

        var healthy = await Data(await admin.GetAsync(Api + "notifications"));
        healthy.GetProperty("items").EnumerateArray()
            .Should().NotContain(x => x.GetProperty("kind").GetString() == "system");
    }

    [Fact]
    public async Task Backup_keeps_the_newest_files_and_retention_spares_the_controlled_trail()
    {
        await factory.PrepareAsync();
        var directory = Directory.CreateTempSubdirectory("ffs-backup-test-");
        try
        {
            File.WriteAllText(Path.Combine(directory.FullName, "ffs-scheduled-20200101-000000.json"), "{}");
            File.WriteAllText(Path.Combine(directory.FullName, "ffs-scheduled-20200102-000000.json"), "{}");
            File.WriteAllText(Path.Combine(directory.FullName, "keep-me.json"), "{}");
            using var host = Host(new FakeEmail(), directory.FullName);
            using var admin = Client(host);

            (await RunAsync(admin, JobNames.Backup)).GetProperty("lastStatus").GetString().Should().Be("succeeded");
            var files = directory.GetFiles().Select(x => x.Name).ToList();
            files.Should().HaveCount(3).And.Contain("keep-me.json").And.Contain("ffs-scheduled-20200102-000000.json");

            var marker = Guid.NewGuid().ToString("N");
            await using (var scope = host.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<FFSDbContext>();
                var old = DateTimeOffset.UtcNow.AddDays(-400);
                db.AuditEntries.AddRange(
                    Entry(marker, AuditCategories.Finance, old),
                    Entry(marker, AuditCategories.Controlled, old),
                    Entry(marker, AuditCategories.Finance, DateTimeOffset.UtcNow.AddDays(-300)));
                await db.SaveChangesAsync();
            }

            await RunAsync(admin, JobNames.Retention);
            var kept = await ReadAsync(host, db => db.AuditEntries.Where(x => x.Reference == marker).ToListAsync());
            kept.Should().HaveCount(2).And.Contain(x => x.Category == AuditCategories.Controlled);
        }
        finally
        {
            directory.Delete(recursive: true);
        }
    }

    [Fact]
    public async Task Licence_reminders_reach_the_holder_but_not_their_colleagues()
    {
        await factory.PrepareAsync();
        using var host = Host(new FakeEmail());
        using var admin = Client(host);
        using var staff = host.CreateClient();
        staff.DefaultRequestHeaders.Authorization = new("Bearer", factory.StaffToken);

        async Task ExpireAsync(string address, int days)
        {
            await using var scope = host.Services.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<FFSDbContext>().Users
                .Where(x => x.Email == address)
                .ExecuteUpdateAsync(set => set.SetProperty(
                    x => x.LicenseExpiresAt, DateOnly.FromDateTime(DateTime.Today).AddDays(days)));
        }

        async Task<List<string?>> LicencesAsync(HttpClient client) =>
            (await Data(await client.GetAsync(Api + "notifications"))).GetProperty("items").EnumerateArray()
                .Where(x => x.GetProperty("kind").GetString() == "licence")
                .Select(x => x.GetProperty("title").GetString()).ToList();

        await ExpireAsync(factory.AdminEmail, 10);
        (await LicencesAsync(staff)).Should().BeEmpty();

        await ExpireAsync(factory.StaffEmail, 10);
        (await LicencesAsync(staff)).Should().Equal("Your professional licence");
        (await LicencesAsync(admin)).Should().HaveCount(2);
    }

    [Fact]
    public async Task Only_super_admins_can_see_or_start_jobs()
    {
        await factory.PrepareAsync();
        using var staff = factory.CreateAuthorizedClient(factory.StaffToken);
        (await staff.GetAsync(Api + "jobs")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await staff.PostAsync(Api + "jobs/alert-scan/run", null)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        (await admin.PostAsync(Api + "jobs/nope/run", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await admin.PostAsync(Api + "jobs/backup/run", null)).IsSuccessStatusCode
            .Should().BeFalse("no backup folder is configured");
        var board = await Data(await admin.GetAsync(Api + "jobs"));
        board.GetProperty("jobs").GetArrayLength().Should().Be(JobNames.All.Count);
    }

    private WebApplicationFactory<Program> Host(FakeEmail email, string backupDirectory = "") =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Jobs:RunAt", "00:00");
            builder.UseSetting("Jobs:SummaryAt", "00:00");
            builder.UseSetting("Jobs:SummaryEmails", "true");
            builder.UseSetting("Jobs:BackupDirectory", backupDirectory);
            builder.UseSetting("Jobs:BackupKeep", "2");
            builder.UseSetting("Jobs:AuditRetentionDays", "365");
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<IEmailSender>();
                services.AddSingleton<IEmailSender>(email);
            });
        });

    private HttpClient Client(WebApplicationFactory<Program> host)
    {
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", factory.AdminToken);
        return client;
    }

    private static async Task RunDueAsync(WebApplicationFactory<Program> host)
    {
        await using var scope = host.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IJobService>().RunDueAsync(CancellationToken.None);
    }

    private static async Task<JsonElement> RunAsync(HttpClient admin, string job) =>
        await Data(await admin.PostAsync(Api + $"jobs/{job}/run", null));

    private static async Task<T> ReadAsync<T>(WebApplicationFactory<Program> host, Func<FFSDbContext, Task<T>> read)
    {
        await using var scope = host.Services.CreateAsyncScope();
        return await read(scope.ServiceProvider.GetRequiredService<FFSDbContext>());
    }

    private static AuditEntry Entry(string marker, string category, DateTimeOffset at) => new()
    {
        Action = "Test", Entity = "Test", Category = category, Reference = marker, OccurredAt = at
    };

    private static async Task<Guid> LowStockMedicineAsync(HttpClient admin)
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        return (await Data(await admin.PostAsJsonAsync(Api + "inventory/medicines", new
        {
            generic = $"Job medicine {suffix}", brand = $"Jobmed {suffix}", form = "Tablet", schedule = "OTC",
            sku = $"JOB-{suffix}", unitPrice = 10m, costPrice = 4m, reorderMin = 5, reorderMax = 50
        }))).GetProperty("id").GetGuid();
    }

    private async Task SellAsync(HttpClient admin)
    {
        var medicineId = await LowStockMedicineAsync(admin);
        await Data(await admin.PostAsJsonAsync(Api + "inventory/batches", new
        {
            medicineId, branchId = factory.AdminBranchId, batchNo = $"SELL-{medicineId:N}"[..20],
            expiry = DateOnly.FromDateTime(DateTime.Today).AddYears(1), quantity = 20, unitCost = 4m
        }));
        await Data(await admin.PostAsJsonAsync(Api + "billing/invoices", new
        {
            walkInName = "Job customer", lines = new[] { new { medicineId, quantity = 2 } }
        }));
    }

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

    internal sealed class FakeEmail : IEmailSender
    {
        public List<EmailMessage> Sent { get; } = [];
        public string? FailFor { get; set; }
        public bool Enabled => true;

        public Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
        {
            if (message.To == FailFor) throw new InvalidOperationException("Mailbox unavailable.");
            Sent.Add(message);
            return Task.CompletedTask;
        }
    }
}
