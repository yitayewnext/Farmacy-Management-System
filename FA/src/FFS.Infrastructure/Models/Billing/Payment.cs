namespace FFS.Infrastructure.Models.Billing;

public sealed class Payment : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid BranchId { get; set; }
    public Guid? InvoiceId { get; set; }
    public Invoice? Invoice { get; set; }
    public Guid? AccountId { get; set; }
    public CustomerAccount? Account { get; set; }
    public Guid? ClaimId { get; set; }
    public Claim? Claim { get; set; }
    public string PayerName { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public string Method { get; set; } = string.Empty;
    public DateTimeOffset ReceivedAt { get; set; }
    public Guid ReceivedByUserId { get; set; }
    public string Note { get; set; } = string.Empty;

    public ICollection<PaymentAllocation> Allocations { get; set; } = [];
}
