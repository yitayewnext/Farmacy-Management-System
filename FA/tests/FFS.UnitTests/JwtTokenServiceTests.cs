using System.IdentityModel.Tokens.Jwt;
using FFS.Shared.Authentication;
using FluentAssertions;
using Microsoft.Extensions.Options;

namespace FFS.UnitTests;

public sealed class JwtTokenServiceTests
{
    private static JwtTokenService CreateService(string key = "unit-test-signing-key-0123456789abcdefghij") =>
        new(Options.Create(new JwtOptions
        {
            Issuer = "FFS.Api",
            Audience = "FFS.UI",
            SigningKey = key,
            AccessTokenMinutes = 15
        }));

    private static UserTokenClaims SampleClaims() => new(
        Guid.NewGuid(),
        "admin@addispharma.test",
        "Super Admin",
        "SuperAdmin",
        Guid.NewGuid(),
        ["settings.manage", "staff.manage", "settings.manage"]);

    [Fact]
    public void Access_token_carries_identity_role_branch_and_permissions()
    {
        var claims = SampleClaims();
        var token = CreateService().CreateAccessToken(claims);
        var parsed = new JwtSecurityTokenHandler().ReadJwtToken(token.Token);

        parsed.Issuer.Should().Be("FFS.Api");
        parsed.Audiences.Should().Contain("FFS.UI");
        parsed.Claims.Should().Contain(claim => claim.Type == AppClaimTypes.Role && claim.Value == "SuperAdmin");
        parsed.Claims.Should().Contain(claim => claim.Type == AppClaimTypes.BranchId && claim.Value == claims.BranchId!.Value.ToString());
        parsed.Claims.Where(claim => claim.Type == AppClaimTypes.Permission)
            .Select(claim => claim.Value)
            .Should().BeEquivalentTo("settings.manage", "staff.manage");
    }

    [Fact]
    public void Access_token_expires_within_configured_window()
    {
        var token = CreateService().CreateAccessToken(SampleClaims());

        token.ExpiresAt.Should().BeCloseTo(DateTimeOffset.UtcNow.AddMinutes(15), TimeSpan.FromMinutes(1));
    }

    [Fact]
    public void Access_token_requires_a_long_signing_key() =>
        FluentActions.Invoking(() => CreateService("too-short").CreateAccessToken(SampleClaims()))
            .Should().Throw<InvalidOperationException>();

    [Fact]
    public void Challenge_token_round_trips_user_id()
    {
        var service = CreateService();
        var userId = Guid.NewGuid();

        var token = service.CreateChallengeToken(userId, TimeSpan.FromMinutes(5));

        service.ValidateChallengeToken(token).Should().Be(userId);
    }

    [Fact]
    public void Challenge_token_validates_with_a_different_instance()
    {
        var userId = Guid.NewGuid();
        var token = CreateService().CreateChallengeToken(userId, TimeSpan.FromMinutes(5));

        CreateService().ValidateChallengeToken(token).Should().Be(userId);
    }

    [Fact]
    public void Challenge_token_rejects_access_tokens()
    {
        var service = CreateService();
        var accessToken = service.CreateAccessToken(SampleClaims());

        service.ValidateChallengeToken(accessToken.Token).Should().BeNull();
    }

    [Fact]
    public void Challenge_token_rejects_tampered_tokens()
    {
        var service = CreateService();
        var token = service.CreateChallengeToken(Guid.NewGuid(), TimeSpan.FromMinutes(5));

        service.ValidateChallengeToken(token[..^2] + "xx").Should().BeNull();
    }

    [Fact]
    public void Refresh_tokens_are_random_and_url_safe()
    {
        var service = CreateService();

        var first = service.CreateRefreshToken();
        var second = service.CreateRefreshToken();

        first.Should().NotBe(second);
        first.Should().NotContain("=");
    }
}
