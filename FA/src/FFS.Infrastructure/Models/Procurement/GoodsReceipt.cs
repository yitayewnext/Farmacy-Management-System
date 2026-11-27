namespace FFS.Infrastructure.Models.Procurement;

public sealed class GoodsReceipt : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid? PurchaseOrderId { get; set; }
    public PurchaseOrder? PurchaseOrder { get; set; }
    public Guid SupplierId { get; set; }
    public Supplier Supplier { get; set; } = null!;
    public Guid BranchId { get; set; }
    public DateTimeOffset ReceivedAt { get; set; }
    public Guid ReceivedByUserId { get; set; }
    public string Note { get; set; } = string.Empty;

    public ICollection<GoodsReceiptLine> Lines { get; set; } = [];
}
