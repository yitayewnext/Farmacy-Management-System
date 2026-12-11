using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Billing;

public sealed class InvoiceStockAllocation : EntityBase
{
    public Guid InvoiceId { get; set; }
    public Invoice Invoice { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public Guid BatchId { get; set; }
    public Batch Batch { get; set; } = null!;
    public int Quantity { get; set; }

    /// <summary>Units already handed back through an <see cref="InvoiceReturn"/>.</summary>
    public int ReturnedQuantity { get; set; }

    public bool Restored { get; set; }
}
