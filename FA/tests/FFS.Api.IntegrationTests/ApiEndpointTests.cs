using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using OtpNet;

namespace FFS.Api.IntegrationTests;

public sealed class ApiEndpointTests : IClassFixture<FFSApiFactory>
{
    private readonly FFSApiFactory _factory;

    public ApiEndpointTests(FFSApiFactory factory) => _factory = factory;

    private static async Task<JsonDocument> ReadEnvelopeAsync(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        return JsonDocument.Parse(text);
    }

    private async Task<(HttpResponseMessage Response, JsonDocument Body)> SendAsync(
        HttpClient client,
        HttpMethod method,
        string path,
        object? body = null)
    {
        using var request = new HttpRequestMessage(method, path);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }

        var response = await client.SendAsync(request);
        var document = await ReadEnvelopeAsync(response);
        return (response, document);
    }

    private async Task<HttpClient> AdminAsync() =>
        _factory.CreateAuthorizedClient((await _factory.PrepareAsync()).AdminToken);

    private async Task<HttpClient> StaffAsync() =>
        _factory.CreateAuthorizedClient((await _factory.PrepareAsync()).StaffToken);

    [Fact]
    public async Task Health_endpoint_is_anonymous()
    {
        using var client = _factory.CreateClient();
        var response = await client.GetAsync("/health");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Protected_endpoint_returns_standard_401_envelope()
    {
        using var client = _factory.CreateClient();
        var (response, body) = await SendAsync(client, HttpMethod.Get, "/api/v1/inventory/kpis");

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        body.RootElement.GetProperty("success").GetBoolean().Should().BeFalse();
        body.RootElement.GetProperty("message").GetString().Should().NotBeNullOrWhiteSpace();
        body.RootElement.GetProperty("traceId").GetString().Should().NotBeNullOrWhiteSpace();
    }

    [Fact]
    public async Task Bootstrap_status_reports_an_initialised_workspace()
    {
        await _factory.PrepareAsync();
        using var client = _factory.CreateClient();

        var (response, body) = await SendAsync(client, HttpMethod.Get, "/api/v1/auth/bootstrap/status");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        body.RootElement.GetProperty("success").GetBoolean().Should().BeTrue();
        body.RootElement.GetProperty("data").GetProperty("isInitialized").GetBoolean().Should().BeTrue();
        body.RootElement.GetProperty("data").GetProperty("userCount").GetInt32().Should().BeGreaterThan(0);
    }

    [Fact]
    public async Task Login_with_wrong_password_returns_401_envelope()
    {
        await _factory.PrepareAsync();
        using var client = _factory.CreateClient();

        var (response, body) = await SendAsync(client, HttpMethod.Post, "/api/v1/auth/login", new
        {
            email = _factory.AdminEmail,
            password = "definitely-wrong"
        });

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        body.RootElement.GetProperty("success").GetBoolean().Should().BeFalse();
        body.RootElement.TryGetProperty("errors", out _).Should().BeTrue();
    }

    [Fact]
    public async Task Approved_registrations_sign_in_with_the_signup_password()
    {
        using var admin = await AdminAsync();
        using var staff = await StaffAsync();
        using var applicant = _factory.CreateClient();
        var email = $"applicant-{Guid.NewGuid():N}@ffs.test";
        const string password = "SignupOnly@2026";

        using var submitted = await applicant.PostAsJsonAsync("/api/v1/auth/registrations", new
        {
            fullName = "Test Applicant",
            email,
            password
        });
        submitted.StatusCode.Should().Be(HttpStatusCode.OK);
        using var registration = await ReadEnvelopeAsync(submitted);
        var id = registration.RootElement.GetProperty("data").GetProperty("id").GetGuid();

        var credentials = new { email, password };
        using var pendingLogin = await applicant.PostAsJsonAsync("/api/v1/auth/login", credentials);
        pendingLogin.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        var path = $"/api/v1/auth/registrations/{id}/decision";
        var decision = new { approve = true, roleCode = "DispensingPharmacist", branchId = _factory.AdminBranchId };
        using var forbidden = await staff.PostAsJsonAsync(path, decision);
        forbidden.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        using var approved = await admin.PostAsJsonAsync(path, decision);
        approved.StatusCode.Should().Be(HttpStatusCode.OK);
        using var approval = await ReadEnvelopeAsync(approved);
        var approvedRequest = approval.RootElement.GetProperty("data");
        approvedRequest.GetProperty("status").GetString().Should().Be("Approved");
        approvedRequest.TryGetProperty("passwordHash", out _).Should().BeFalse();

        using var signedIn = await applicant.PostAsJsonAsync("/api/v1/auth/login", credentials);
        signedIn.StatusCode.Should().Be(HttpStatusCode.OK);
        using var login = await ReadEnvelopeAsync(signedIn);
        var user = login.RootElement.GetProperty("data").GetProperty("session").GetProperty("user");
        user.GetProperty("email").GetString().Should().Be(email);
        user.GetProperty("branchId").GetGuid().Should().Be(_factory.AdminBranchId);
    }

    [Fact]
    public async Task Cashier_cannot_request_shift_history_for_another_branch()
    {
        using var admin = await AdminAsync();
        var (created, branch) = await SendAsync(admin, HttpMethod.Post, "/api/v1/branches", new
        {
            name = "Shift scope branch",
            code = "SHIFT-SCOPE"
        });
        created.StatusCode.Should().Be(HttpStatusCode.OK);
        var branchId = branch.RootElement.GetProperty("data").GetProperty("id").GetGuid();

        using var staff = await StaffAsync();
        var (rejected, body) = await SendAsync(staff, HttpMethod.Get, $"/api/v1/shifts?branchId={branchId}");

        rejected.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        body.RootElement.GetProperty("success").GetBoolean().Should().BeFalse();
    }

    [Fact]
    public async Task Admin_profile_reports_role_and_branch()
    {
        using var client = await AdminAsync();

        var (response, body) = await SendAsync(client, HttpMethod.Get, "/api/v1/auth/me");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var data = body.RootElement.GetProperty("data");
        data.GetProperty("email").GetString().Should().Be(_factory.AdminEmail);
        data.GetProperty("roleCode").GetString().Should().Be("SuperAdmin");
        data.GetProperty("branchId").GetString().Should().Be(_factory.AdminBranchId.ToString());
    }

    [Fact]
    public async Task Validation_failures_return_the_standard_envelope()
    {
        using var client = await AdminAsync();

        var (response, body) = await SendAsync(client, HttpMethod.Post, "/api/v1/branches", new { });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        body.RootElement.GetProperty("success").GetBoolean().Should().BeFalse();
        body.RootElement.GetProperty("message").GetString().Should().NotBeNullOrWhiteSpace();
        body.RootElement.GetProperty("errors").GetArrayLength().Should().BeGreaterThan(0);
        body.RootElement.GetProperty("errors")[0].GetProperty("field").GetString()
            .Should().MatchRegex("^[a-z]");
    }

    [Fact]
    public async Task Admin_can_create_a_branch_and_read_it_back()
    {
        using var client = await AdminAsync();
        var code = $"TST-{Guid.NewGuid():N}"[..10].ToUpperInvariant();

        var (created, createdBody) = await SendAsync(client, HttpMethod.Post, "/api/v1/branches", new
        {
            name = "Test Branch",
            code,
            kind = "branch",
            state = "active",
            city = "Addis Ababa"
        });

        created.StatusCode.Should().Be(HttpStatusCode.OK);
        var branchId = createdBody.RootElement.GetProperty("data").GetProperty("id").GetString();
        branchId.Should().NotBeNullOrWhiteSpace();

        var (fetched, fetchedBody) = await SendAsync(client, HttpMethod.Get, $"/api/v1/branches/{branchId}");

        fetched.StatusCode.Should().Be(HttpStatusCode.OK);
        fetchedBody.RootElement.GetProperty("data").GetProperty("code").GetString().Should().Be(code);
    }

    [Fact]
    public async Task Staff_without_permission_receives_403_but_keeps_operational_reads()
    {
        using var staff = await StaffAsync();

        var (denied, deniedBody) = await SendAsync(staff, HttpMethod.Get, "/api/v1/backup/preview");
        denied.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        deniedBody.RootElement.GetProperty("success").GetBoolean().Should().BeFalse();

        var (allowed, _) = await SendAsync(staff, HttpMethod.Get, $"/api/v1/inventory/kpis?branchId={_factory.AdminBranchId}");
        allowed.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Multiple_words_in_routes_use_kebab_case()
    {
        using var client = await AdminAsync();

        var (response, body) = await SendAsync(
            client,
            HttpMethod.Post,
            "/api/v1/branch-operations/transfers",
            new { });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        body.RootElement.GetProperty("success").GetBoolean().Should().BeFalse();
        body.RootElement.GetProperty("errors").GetArrayLength().Should().BeGreaterThan(0);
    }

    [Fact]
    public async Task Two_factor_enrollment_and_sign_in_challenge_work_end_to_end()
    {
        await _factory.PrepareAsync();
        using var admin = _factory.CreateAuthorizedClient(_factory.AdminToken);
        var email = $"tfa-{Guid.NewGuid():N}@addispharma.test";
        const string password = "Tfa@123456";

        var (create, _) = await SendAsync(admin, HttpMethod.Post, "/api/v1/staff", new
        {
            name = "Two Factor User",
            email,
            phone = "+251911000099",
            roleCode = "DispensingPharmacist",
            branchId = _factory.AdminBranchId,
            temporaryPassword = password
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK);

        using var anonymous = _factory.CreateClient();
        var (login, loginBody) = await SendAsync(anonymous, HttpMethod.Post, "/api/v1/auth/login", new
        {
            email,
            password
        });
        login.StatusCode.Should().Be(HttpStatusCode.OK);
        var accessToken = loginBody.RootElement.GetProperty("data")
            .GetProperty("session").GetProperty("accessToken").GetString();
        accessToken.Should().NotBeNullOrWhiteSpace();

        using var user = _factory.CreateAuthorizedClient(accessToken!);
        var (setup, setupBody) = await SendAsync(user, HttpMethod.Post, "/api/v1/auth/two-factor/setup");
        setup.StatusCode.Should().Be(HttpStatusCode.OK);
        var secret = setupBody.RootElement.GetProperty("data").GetProperty("secret").GetString();
        secret.Should().NotBeNullOrWhiteSpace();

        var enrollmentCode = new Totp(Base32Encoding.ToBytes(secret), step: 30).ComputeTotp();
        var (enable, enableBody) = await SendAsync(user, HttpMethod.Post, "/api/v1/auth/two-factor/enable", new
        {
            code = enrollmentCode
        });
        enable.StatusCode.Should().Be(HttpStatusCode.OK);
        enableBody.RootElement.GetProperty("data").GetProperty("recoveryCodes")
            .GetArrayLength().Should().Be(8);

        var (challenged, challengedBody) = await SendAsync(anonymous, HttpMethod.Post, "/api/v1/auth/login", new
        {
            email,
            password
        });
        challenged.StatusCode.Should().Be(HttpStatusCode.OK);
        challengedBody.RootElement.GetProperty("data").GetProperty("requiresTwoFactor")
            .GetBoolean().Should().BeTrue();
        var challengeToken = challengedBody.RootElement.GetProperty("data")
            .GetProperty("challengeToken").GetString();
        challengeToken.Should().NotBeNullOrWhiteSpace();

        var verificationCode = new Totp(Base32Encoding.ToBytes(secret), step: 30).ComputeTotp();
        var (verified, verifiedBody) = await SendAsync(anonymous, HttpMethod.Post, "/api/v1/auth/login/two-factor", new
        {
            challengeToken,
            code = verificationCode
        });
        verified.StatusCode.Should().Be(HttpStatusCode.OK);
        verifiedBody.RootElement.GetProperty("data").GetProperty("accessToken")
            .GetString().Should().NotBeNullOrWhiteSpace();
    }

    [Fact]
    public async Task Missing_resource_returns_404_envelope()
    {
        using var client = await AdminAsync();

        var (response, body) = await SendAsync(client, HttpMethod.Get, $"/api/v1/inventory/medicines/{Guid.NewGuid()}");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        body.RootElement.GetProperty("success").GetBoolean().Should().BeFalse();
        body.RootElement.GetProperty("message").GetString().Should().NotBeNullOrWhiteSpace();
    }
}
