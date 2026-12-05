using FFS.Infrastructure.Models.Core;

namespace FFS.Infrastructure.Models.Inventory;

public sealed class StockCount : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid BranchId { get; set; }
    public Branch Branch { get; set; } = null!;
    public string Status { get; set; } = "Open";
    public string Note { get; set; } = string.Empty;
    public DateTimeOffset? SubmittedAt { get; set; }
    public Guid? SubmittedByUserId { get; set; }
    public DateTimeOffset? ApprovedAt { get; set; }
    public Guid? ApprovedByUserId { get; set; }
    public ICollection<StockCountLine> Lines { get; set; } = [];
}

public sealed class StockCountLine : EntityBase
{
    public Guid StockCountId { get; set; }
    public Guid BatchId { get; set; }
    public Batch Batch { get; set; } = null!;
    public long BatchVersion { get; set; }
    public int Expected { get; set; }
    public int? Counted { get; set; }
}
