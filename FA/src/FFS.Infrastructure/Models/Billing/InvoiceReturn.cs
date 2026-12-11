using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Billing;

/// <summary>
/// Goods returned against a paid walk-in (counter) invoice. Prescription sales use <c>DispenseReturn</c>.
/// </summary>
public sealed class InvoiceReturn : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid InvoiceId { get; set; }
    public Invoice Invoice { get; set; } = null!;
    public Guid BranchId { get; set; }
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public Guid BatchId { get; set; }
    public Batch Batch { get; set; } = null!;
    public string BatchNo { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public decimal NetAmount { get; set; }
    public decimal Tax { get; set; }
    public decimal Refund { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Disposition { get; set; } = string.Empty;
    public Guid? RefundPaymentId { get; set; }
    public Payment? RefundPayment { get; set; }
    public DateTimeOffset LoggedAt { get; set; }
    public Guid LoggedByUserId { get; set; }
    public string Note { get; set; } = string.Empty;
}
