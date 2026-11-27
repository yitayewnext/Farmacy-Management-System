using FFS.Infrastructure.Models.Procurement;

namespace FFS.Infrastructure.Models.Finance;

public sealed class SupplierPayment : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid SupplierId { get; set; }
    public Supplier Supplier { get; set; } = null!;
    public decimal Amount { get; set; }
    public string Method { get; set; } = string.Empty;
    public DateOnly PaidAt { get; set; }
    public string Reference { get; set; } = string.Empty;
    public string Note { get; set; } = string.Empty;
    public Guid RecordedByUserId { get; set; }
}
