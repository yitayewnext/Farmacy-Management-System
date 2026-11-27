using FFS.Shared.Exceptions;
using FFS.Shared.Constants;
using FFS.Shared.Domain;

namespace FFS.Infrastructure.Models.Billing;

public sealed class Claim : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid InvoiceId { get; set; }
    public Invoice Invoice { get; set; } = null!;
    public Guid PayerId { get; set; }
    public Payer Payer { get; set; } = null!;
    public Guid? PolicyId { get; set; }
    public Policy? Policy { get; set; }
    public Guid? CustomerId { get; set; }
    public CustomerAccount? Customer { get; set; }
    public decimal Claimed { get; set; }
    public decimal Approved { get; set; }
    public string Status { get; set; } = "Draft";
    public DateTimeOffset? SubmittedAt { get; set; }
    public DateTimeOffset? SettledAt { get; set; }
    public string Note { get; set; } = string.Empty;

    public decimal Due => Approved > 0 ? Approved : Claimed;

    public void Submit(DateTimeOffset at)
    {
        if (!ClaimStatuses.CanSubmit(Status))
        {
            throw new DomainRuleException("Only draft claims can be submitted.");
        }

        Status = ClaimStatuses.Submitted;
        SubmittedAt = at;
    }

    public void BeginReview()
    {
        if (!ClaimStatuses.CanReview(Status))
        {
            throw new DomainRuleException("Only submitted claims can move to review.");
        }

        Status = ClaimStatuses.InReview;
    }

    public decimal Approve(decimal requestedAmount)
    {
        if (!ClaimStatuses.CanDecide(Status))
        {
            throw new DomainRuleException("Only submitted or in-review claims can be approved.");
        }

        var amount = MoneyMath.Round(requestedAmount);
        if (amount <= 0)
        {
            throw new DomainValidationException(
                "amount",
                "The approved amount must be greater than zero.");
        }

        Approved = Math.Min(amount, Claimed);
        Status = Approved >= Claimed
            ? ClaimStatuses.Approved
            : ClaimStatuses.PartiallyApproved;

        return Approved;
    }

    public void Reject()
    {
        if (!ClaimStatuses.CanDecide(Status))
        {
            throw new DomainRuleException("Only submitted or in-review claims can be rejected.");
        }

        Status = ClaimStatuses.Rejected;
    }

    public void Settle(DateTimeOffset at)
    {
        if (!ClaimStatuses.CanSettle(Status))
        {
            throw new DomainRuleException("Only approved claims can be settled.");
        }

        Status = ClaimStatuses.Paid;
        SettledAt = at;
    }
}
