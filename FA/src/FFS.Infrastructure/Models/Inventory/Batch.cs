using FFS.Infrastructure.Models.Core;

namespace FFS.Infrastructure.Models.Inventory;

public sealed class Batch : AuditableEntity
{
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public Guid BranchId { get; set; }
    public Branch Branch { get; set; } = null!;
    public Guid? SupplierId { get; set; }
    public Guid? GoodsReceiptId { get; set; }
    public string BatchNo { get; set; } = string.Empty;
    public DateOnly Expiry { get; set; }
    public int ReceivedQty { get; set; }
    public int QuantityOnHand { get; set; }
    public decimal UnitCost { get; set; }
    public string Location { get; set; } = string.Empty;
    public DateTimeOffset ReceivedAt { get; set; }
    public bool Quarantined { get; set; }
    public string Note { get; set; } = string.Empty;
}
