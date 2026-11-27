namespace FFS.Infrastructure.Models.Billing;

public sealed class PaymentAllocation : EntityBase
{
    public Guid PaymentId { get; set; }
    public Payment Payment { get; set; } = null!;
    public Guid InvoiceId { get; set; }
    public Invoice Invoice { get; set; } = null!;
    public decimal Amount { get; set; }
}
