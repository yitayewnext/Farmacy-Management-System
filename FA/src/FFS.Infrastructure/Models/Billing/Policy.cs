namespace FFS.Infrastructure.Models.Billing;

public sealed class Policy : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid PayerId { get; set; }
    public Payer Payer { get; set; } = null!;
    public Guid CustomerId { get; set; }
    public CustomerAccount Customer { get; set; } = null!;
    public string MemberId { get; set; } = string.Empty;
    public string Plan { get; set; } = string.Empty;
    public decimal Copay { get; set; }
    public decimal AnnualLimit { get; set; }
    public decimal UsedAmount { get; set; }
    public DateOnly ValidUntil { get; set; }
    public string Status { get; set; } = "Pending";
    public DateTimeOffset? VerifiedAt { get; set; }
    public string Note { get; set; } = string.Empty;

    public bool Verify(DateOnly today, DateTimeOffset at)
    {
        var renewed = ValidUntil < today;
        if (renewed)
        {
            ValidUntil = today.AddDays(365);
        }

        Status = "Verified";
        VerifiedAt = at;
        return renewed;
    }
}
