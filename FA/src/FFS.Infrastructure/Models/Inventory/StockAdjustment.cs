using FFS.Infrastructure.Models.Core;

namespace FFS.Infrastructure.Models.Inventory;

public sealed class StockAdjustment : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public Guid? BatchId { get; set; }
    public Batch? Batch { get; set; }
    public Guid BranchId { get; set; }
    public Branch Branch { get; set; } = null!;
    public string Reason { get; set; } = string.Empty;
    public int QuantityDelta { get; set; }
    public int QuantityBefore { get; set; }
    public int QuantityAfter { get; set; }
    public string Note { get; set; } = string.Empty;
    public DateTimeOffset LoggedAt { get; set; }
    public Guid LoggedByUserId { get; set; }
}
