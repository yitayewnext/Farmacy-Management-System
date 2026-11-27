using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Procurement;

public sealed class GoodsReceiptLine : EntityBase
{
    public Guid GoodsReceiptId { get; set; }
    public GoodsReceipt GoodsReceipt { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public Guid? BatchId { get; set; }
    public string BatchNo { get; set; } = string.Empty;
    public DateOnly? MfgDate { get; set; }
    public DateOnly Expiry { get; set; }
    public int Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public string Shelf { get; set; } = string.Empty;
}
