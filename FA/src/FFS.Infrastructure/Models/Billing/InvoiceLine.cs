using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Billing;

public sealed class InvoiceLine : EntityBase
{
    public Guid InvoiceId { get; set; }
    public Invoice Invoice { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public int Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal LineTotal { get; set; }
}
