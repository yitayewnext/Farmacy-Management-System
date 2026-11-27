using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Procurement;

public sealed class PurchaseOrderLine : EntityBase
{
    public Guid PurchaseOrderId { get; set; }
    public PurchaseOrder PurchaseOrder { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public int OrderedQty { get; set; }
    public int ReceivedQty { get; set; }
    public decimal UnitCost { get; set; }
}
