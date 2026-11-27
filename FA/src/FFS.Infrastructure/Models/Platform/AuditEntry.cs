namespace FFS.Infrastructure.Models.Platform;

public sealed class AuditEntry : EntityBase
{
    public DateTimeOffset OccurredAt { get; set; }
    public Guid? ActorUserId { get; set; }
    public string ActorName { get; set; } = string.Empty;
    public string ActorRole { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string Entity { get; set; } = string.Empty;
    public string? EntityId { get; set; }
    public string Detail { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Severity { get; set; } = "info";
    public string Reference { get; set; } = string.Empty;
    public Guid? BranchId { get; set; }
    public string? IpAddress { get; set; }
}
