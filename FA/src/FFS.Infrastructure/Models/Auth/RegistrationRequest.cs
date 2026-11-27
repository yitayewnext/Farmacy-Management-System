namespace FFS.Infrastructure.Models.Auth;

public sealed class RegistrationRequest : AuditableEntity
{
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string Status { get; set; } = "Pending";
    public Guid? DecidedByUserId { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
    public string Reason { get; set; } = string.Empty;
    public Guid? CreatedUserId { get; set; }
}
