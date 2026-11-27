using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using FFS.Shared.Authentication;

namespace FFS.Api.Services;

public sealed class HttpContextCurrentUserService(IHttpContextAccessor accessor) : ICurrentUserService
{
    private ClaimsPrincipal? Principal => accessor.HttpContext?.User;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated ?? false;

    public Guid? UserId =>
        Guid.TryParse(Find(JwtRegisteredClaimNames.Sub), out var id) ? id : null;

    public string? Email => Find(JwtRegisteredClaimNames.Email);

    public string? Name => Find(JwtRegisteredClaimNames.Name);

    public string? Role => Find(AppClaimTypes.Role);

    public Guid? BranchId =>
        Guid.TryParse(Find(AppClaimTypes.BranchId), out var id) ? id : null;

    public IReadOnlyCollection<string> Permissions =>
        Principal?
            .FindAll(AppClaimTypes.Permission)
            .Select(claim => claim.Value)
            .Distinct(StringComparer.Ordinal)
            .ToArray()
        ?? [];

    public bool HasPermission(string permission) =>
        Permissions.Contains(permission, StringComparer.Ordinal);

    public bool IsInRole(string role) =>
        string.Equals(Role, role, StringComparison.Ordinal);

    private string? Find(string type) => Principal?.FindFirst(type)?.Value;
}
