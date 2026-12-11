using FFS.Api.Authorization;
using System.IdentityModel.Tokens.Jwt;
using System.Text;
using System.Text.Json;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Security;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace FFS.Api.Extensions;

public static class SecurityExtensions
{
    public static IServiceCollection AddFFSSecurity(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var jwt = configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>()
            ?? new JwtOptions();

        if (string.IsNullOrWhiteSpace(jwt.SigningKey))
        {
            throw new InvalidOperationException(
                "Jwt:SigningKey must be configured before the API can start.");
        }

        services.Configure<JwtOptions>(configuration.GetSection(JwtOptions.SectionName));
        services.AddSingleton<IJwtTokenService, JwtTokenService>();
        services.AddSingleton<IPasswordHasher, Pbkdf2PasswordHasher>();
        services.AddSingleton<ITwoFactorService, TwoFactorService>();

        services
            .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    ValidIssuer = jwt.Issuer,
                    ValidAudience = jwt.Audience,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.SigningKey)),
                    ClockSkew = TimeSpan.FromSeconds(jwt.ClockSkewSeconds),
                    NameClaimType = JwtRegisteredClaimNames.Name,
                    RoleClaimType = AppClaimTypes.Role
                };
                options.Events = new JwtBearerEvents
                {
                    OnChallenge = async context =>
                    {
                        context.HandleResponse();
                        if (context.Response.HasStarted)
                        {
                            return;
                        }

                        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                        context.Response.ContentType = "application/json";
                        var payload = ApiResponse<object?>.Fail(
                            "Your session has expired. Sign in again.",
                            traceId: context.HttpContext.TraceIdentifier);
                        await context.Response.WriteAsync(
                            JsonSerializer.Serialize(payload, JsonSerializerOptions.Web));
                    },
                    OnForbidden = async context =>
                    {
                        context.Response.StatusCode = StatusCodes.Status403Forbidden;
                        context.Response.ContentType = "application/json";
                        var payload = ApiResponse<object?>.Fail(
                            "You do not have permission to perform this action.",
                            traceId: context.HttpContext.TraceIdentifier);
                        await context.Response.WriteAsync(
                            JsonSerializer.Serialize(payload, JsonSerializerOptions.Web));
                    }
                };
            });

        services.AddAuthorization(options =>
        {
            options.AddPolicy(ApiPolicies.SuperAdmin, policy =>
                policy.RequireRole(SystemRoles.SuperAdmin));

            options.AddPolicy(ApiPolicies.StockReports, policy =>
                policy.RequireClaim(
                    AppClaimTypes.Permission,
                    SystemPermissions.ViewFinancialReports,
                    SystemPermissions.AuditStockCounts,
                    SystemPermissions.OverseeControlledDrugs,
                    SystemPermissions.ExportAuditLogs));

            foreach (var permission in SystemPermissions.AllCodes)
            {
                options.AddPolicy(ApiPolicies.For(permission), policy =>
                    policy.RequireClaim(AppClaimTypes.Permission, permission));
            }
        });

        return services;
    }
}
