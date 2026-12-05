using System.Net.Http.Json;
using System.Text.Json;
using FFS.Infrastructure.DataContexts;
using FFS.Infrastructure.DataContexts.Interceptors;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace FFS.Api.IntegrationTests;

public sealed class FFSApiFactory : WebApplicationFactory<Program>
{
    private static readonly SemaphoreSlim Gate = new(1, 1);

    private readonly SqliteConnection _connection = new("Data Source=:memory:");
    private readonly string? _sqlConnectionString = IsolatedSqlConnectionString();
    private bool _sqlDatabaseReady;
    private bool _initialized;

    public string AdminEmail { get; } = "admin@addispharma.test";
    public string AdminPassword { get; } = "Admin@12345";
    public string StaffEmail { get; } = "dawit@addispharma.test";
    public string StaffPassword { get; } = "Staff@12345";
    public string AdminToken { get; private set; } = string.Empty;
    public string StaffToken { get; private set; } = string.Empty;
    public Guid AdminBranchId { get; private set; }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        if (_sqlConnectionString is null)
        {
            _connection.Open();
        }

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<FFSDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<FFSDbContext>>();
            services.RemoveAll<FFSDbContext>();
            services.AddDbContext<FFSDbContext>((provider, options) =>
            {
                if (_sqlConnectionString is { } connectionString)
                {
                    options.UseSqlServer(connectionString);
                }
                else
                {
                    options.UseSqlite(_connection);
                }

                options.AddInterceptors(
                    provider.GetRequiredService<AuditFieldsInterceptor>(),
                    provider.GetRequiredService<SessionContextInterceptor>());
            });
        });
    }

    public async Task<FFSApiFactory> PrepareAsync()
    {
        if (_initialized)
        {
            return this;
        }

        await Gate.WaitAsync();
        try
        {
            if (_initialized)
            {
                return this;
            }

            using (var scope = Services.CreateScope())
            {
                var database = scope.ServiceProvider.GetRequiredService<FFSDbContext>().Database;
                if (_sqlConnectionString is null)
                {
                    await database.EnsureCreatedAsync();
                }
                else
                {
                    await database.MigrateAsync();
                    _sqlDatabaseReady = true;
                }
            }

            using var client = CreateClient();

            var status = await client.GetFromJsonAsync<JsonElement>(
                "/api/v1/auth/bootstrap/status");
            var initialized = status.GetProperty("data").GetProperty("isInitialized").GetBoolean();

            if (!initialized)
            {
                using var bootstrap = await client.PostAsJsonAsync("/api/v1/auth/bootstrap", new
                {
                    pharmacyLegalName = "FFS PLC",
                    pharmacyTradingName = "FFS",
                    tin = "TIN-001",
                    licenseNumber = "LIC-001",
                    phone = "+251911000000",
                    email = "hello@addispharma.test",
                    address = "Bole, Addis Ababa",
                    branchName = "Bole Main",
                    branchCode = "BOL-01",
                    city = "Addis Ababa",
                    adminName = "Super Admin",
                    adminEmail = AdminEmail,
                    adminPassword = AdminPassword
                });
                bootstrap.EnsureSuccessStatusCode();
            }

            AdminToken = await LoginAsync(client, AdminEmail, AdminPassword);
            AdminBranchId = await ReadBranchIdAsync(client, AdminToken);

            using var createStaff = await AuthorizedAsync(
                client, HttpMethod.Post, "/api/v1/staff", AdminToken, new
                {
                    name = "Dawit Bekele",
                    email = StaffEmail,
                    phone = "+251911000011",
                    roleCode = "DispensingPharmacist",
                    branchId = AdminBranchId,
                    temporaryPassword = StaffPassword
                });
            if (!createStaff.IsSuccessStatusCode && createStaff.StatusCode != System.Net.HttpStatusCode.Conflict)
            {
                createStaff.EnsureSuccessStatusCode();
            }

            StaffToken = await LoginAsync(client, StaffEmail, StaffPassword);

            _initialized = true;
            return this;
        }
        finally
        {
            Gate.Release();
        }
    }

    public HttpClient CreateAuthorizedClient(string token)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task<string> LoginAsync(HttpClient client, string email, string password)
    {
        using var response = await client.PostAsJsonAsync("/api/v1/auth/login", new
        {
            email,
            password,
            rememberMe = false
        });
        response.EnsureSuccessStatusCode();

        var payload = await response.Content.ReadFromJsonAsync<JsonElement>();
        return payload.GetProperty("data").GetProperty("session").GetProperty("accessToken").GetString()
            ?? throw new InvalidOperationException("Login did not return an access token.");
    }

    private static async Task<Guid> ReadBranchIdAsync(HttpClient client, string token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/auth/me");
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        using var response = await client.SendAsync(request);
        response.EnsureSuccessStatusCode();

        var payload = await response.Content.ReadFromJsonAsync<JsonElement>();
        var branchId = payload.GetProperty("data").GetProperty("branchId").GetString();
        return Guid.Parse(branchId!);
    }

    private static async Task<HttpResponseMessage> AuthorizedAsync(
        HttpClient client,
        HttpMethod method,
        string path,
        string token,
        object? body)
    {
        var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }

        return await client.SendAsync(request);
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing)
        {
            _connection.Dispose();
        }
    }

    public override async ValueTask DisposeAsync()
    {
        try
        {
            if (_sqlDatabaseReady)
            {
                _sqlDatabaseReady = false;
                await using var scope = Services.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<FFSDbContext>().Database.EnsureDeletedAsync();
            }
        }
        finally
        {
            await base.DisposeAsync();
        }
    }

    private static string? IsolatedSqlConnectionString()
    {
        var connection = Environment.GetEnvironmentVariable("FFS_TEST_SQL_SERVER");
        if (string.IsNullOrWhiteSpace(connection)) return null;
        return new SqlConnectionStringBuilder(connection)
        {
            InitialCatalog = $"FFS_Test_{Guid.NewGuid():N}",
            AttachDBFilename = string.Empty
        }.ConnectionString;
    }
}
