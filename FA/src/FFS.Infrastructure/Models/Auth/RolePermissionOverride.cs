namespace FFS.Infrastructure.Models.Auth;

public sealed class RolePermissionOverride
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string RoleCode { get; set; } = string.Empty;
    public string PermissionCode { get; set; } = string.Empty;
    public bool Granted { get; set; }
    public Guid? ChangedByUserId { get; set; }
    public DateTimeOffset ChangedAt { get; set; }
}
