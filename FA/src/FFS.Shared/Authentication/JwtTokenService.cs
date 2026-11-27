using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace FFS.Shared.Authentication;

public static class AppClaimTypes
{
    public const string Permission = "permission";
    public const string BranchId = "branch_id";
    public const string Role = "role";
    public const string Purpose = "purpose";
    public const string PurposeTwoFactor = "2fa";
}

public sealed class JwtOptions
{
    public const string SectionName = "Jwt";

    public string Issuer { get; set; } = "FFS.Api";
    public string Audience { get; set; } = "FFS.UI";
    public string SigningKey { get; set; } = string.Empty;
    public int AccessTokenMinutes { get; set; } = 15;
    public int RefreshTokenDays { get; set; } = 7;
    public int RememberRefreshTokenDays { get; set; } = 30;
    public int ClockSkewSeconds { get; set; } = 30;
}

public sealed record UserTokenClaims(
    Guid UserId,
    string Email,
    string Name,
    string Role,
    Guid? BranchId,
    IReadOnlyCollection<string> Permissions);

public sealed record AccessToken(string Token, DateTimeOffset ExpiresAt, string Jti);

public interface IJwtTokenService
{
    AccessToken CreateAccessToken(UserTokenClaims user);
    string CreateRefreshToken();
    string CreateChallengeToken(Guid userId, TimeSpan lifetime);
    Guid? ValidateChallengeToken(string token);
}

public sealed class JwtTokenService : IJwtTokenService
{
    private readonly JwtOptions _options;

    public JwtTokenService(IOptions<JwtOptions> options) => _options = options.Value;

    public AccessToken CreateAccessToken(UserTokenClaims user)
    {
        if (string.IsNullOrWhiteSpace(_options.SigningKey) || _options.SigningKey.Length < 32)
        {
            throw new InvalidOperationException(
                "Jwt:SigningKey must be configured with at least 32 characters.");
        }

        var now = DateTimeOffset.UtcNow;
        var expires = now.AddMinutes(Math.Clamp(_options.AccessTokenMinutes, 1, 240));
        var jti = Guid.NewGuid().ToString("N");

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.UserId.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new(JwtRegisteredClaimNames.Name, user.Name),
            new(JwtRegisteredClaimNames.Jti, jti),
            new(AppClaimTypes.Role, user.Role)
        };

        if (user.BranchId is { } branchId)
        {
            claims.Add(new Claim(AppClaimTypes.BranchId, branchId.ToString()));
        }

        foreach (var permission in user.Permissions.Distinct(StringComparer.Ordinal))
        {
            claims.Add(new Claim(AppClaimTypes.Permission, permission));
        }

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_options.SigningKey));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            issuer: _options.Issuer,
            audience: _options.Audience,
            claims: claims,
            notBefore: now.UtcDateTime,
            expires: expires.UtcDateTime,
            signingCredentials: credentials);

        return new AccessToken(new JwtSecurityTokenHandler().WriteToken(token), expires, jti);
    }

    public string CreateRefreshToken() =>
        Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(48));

    public string CreateChallengeToken(Guid userId, TimeSpan lifetime)
    {
        var now = DateTimeOffset.UtcNow;
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, userId.ToString()),
            new(AppClaimTypes.Purpose, AppClaimTypes.PurposeTwoFactor),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N"))
        };

        var token = new JwtSecurityToken(
            issuer: _options.Issuer,
            audience: _options.Audience,
            claims: claims,
            notBefore: now.UtcDateTime,
            expires: now.Add(lifetime).UtcDateTime,
            signingCredentials: CreateCredentials());

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    public Guid? ValidateChallengeToken(string token)
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            return null;
        }

        try
        {
            var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
            var principal = handler.ValidateToken(
                token,
                new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    ValidIssuer = _options.Issuer,
                    ValidAudience = _options.Audience,
                    IssuerSigningKey = new SymmetricSecurityKey(
                        Encoding.UTF8.GetBytes(_options.SigningKey)),
                    ClockSkew = TimeSpan.FromSeconds(_options.ClockSkewSeconds)
                },
                out _);

            if (principal.FindFirst(AppClaimTypes.Purpose)?.Value != AppClaimTypes.PurposeTwoFactor)
            {
                return null;
            }

            var subject = principal.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;
            return Guid.TryParse(subject, out var userId) ? userId : null;
        }
        catch (Exception ex) when (ex is SecurityTokenException or ArgumentException)
        {
            return null;
        }
    }

    private SigningCredentials CreateCredentials()
    {
        if (string.IsNullOrWhiteSpace(_options.SigningKey) || _options.SigningKey.Length < 32)
        {
            throw new InvalidOperationException(
                "Jwt:SigningKey must be configured with at least 32 characters.");
        }

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_options.SigningKey));
        return new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
    }
}
