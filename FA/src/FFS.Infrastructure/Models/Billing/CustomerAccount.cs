using FFS.Shared.Exceptions;
using FFS.Infrastructure.Models.Dispensing;
using FFS.Shared.Domain;

namespace FFS.Infrastructure.Models.Billing;

public sealed class CustomerAccount : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Type { get; set; } = "Regular patient";
    public string Name { get; set; } = string.Empty;
    public string Contact { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public decimal CreditLimit { get; set; }
    public decimal Balance { get; set; }
    public decimal OpeningBalance { get; set; }
    public int TermsDays { get; set; }
    public Guid? PatientId { get; set; }
    public Patient? Patient { get; set; }
    public string Notes { get; set; } = string.Empty;
    public DateOnly OpenedAt { get; set; }
    public bool IsArchived { get; set; }

    public ICollection<Policy> Policies { get; set; } = [];
    public ICollection<ChronicMedication> ChronicMedications { get; set; } = [];

    public void ChargeOnAccount(decimal amount)
    {
        if (CreditLimit <= 0)
        {
            throw new DomainRuleException("This customer account has no credit limit.");
        }

        if (Balance + amount > CreditLimit)
        {
            throw new DomainRuleException(
                "The charge exceeds the customer's available credit.");
        }

        Balance = MoneyMath.Round(Balance + amount);
    }

    public void ApplyAccountPayment(decimal amount, decimal unapplied)
    {
        Balance = Math.Max(MoneyMath.Round(Balance - amount), 0m);
        if (unapplied > 0)
        {
            OpeningBalance = MoneyMath.Round(OpeningBalance - unapplied);
        }
    }

    public void ReverseCharge(decimal outstanding) =>
        Balance = Math.Max(MoneyMath.Round(Balance - outstanding), 0m);
}
