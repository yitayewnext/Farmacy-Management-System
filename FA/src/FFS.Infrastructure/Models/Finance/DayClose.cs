namespace FFS.Infrastructure.Models.Finance;

public sealed class DayClose : AuditableEntity
{
    public string Number { get; set; } = string.Empty;

    /// <summary>Each branch closes its own business day.</summary>
    public Guid BranchId { get; set; }
    public DateOnly BusinessDate { get; set; }
    public DateTimeOffset ClosedAt { get; set; }
    public Guid ClosedByUserId { get; set; }
    public string SnapshotJson { get; set; } = "{}";
    public string Notes { get; set; } = string.Empty;
    public DateTimeOffset? ReopenedAt { get; set; }
    public Guid? ReopenedByUserId { get; set; }
    public string ReopenReason { get; set; } = string.Empty;
}
