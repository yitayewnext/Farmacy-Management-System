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

    /// <summary>Set on a reversal row: the receipt this negative payment refunds.</summary>
    public Guid? RefundOfPaymentId { get; set; }

    /// <summary>Set on the original receipt once it has been refunded.</summary>
    public DateTimeOffset? RefundedAt { get; set; }

    public string RefundReason { get; set; } = string.Empty;

    public bool IsRefund => RefundOfPaymentId is not null;

    public ICollection<PaymentAllocation> Allocations { get; set; } = [];
}
