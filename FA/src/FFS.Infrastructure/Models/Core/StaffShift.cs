using FFS.Infrastructure.Models.Auth;
using FFS.Shared.Exceptions;
using FFS.Shared.Domain;

namespace FFS.Infrastructure.Models.Core;

public sealed class StaffShift : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid StaffId { get; set; }
    public AppUser Staff { get; set; } = null!;
    public Guid BranchId { get; set; }
    public Branch Branch { get; set; } = null!;
    public DateTimeOffset OpenedAt { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public decimal OpeningFloat { get; set; }
    public decimal CashSales { get; set; }
    public decimal CardSales { get; set; }
    public decimal MobileSales { get; set; }
    public decimal Payouts { get; set; }
    public decimal? CountedCash { get; set; }
    public string Note { get; set; } = string.Empty;

    public decimal ExpectedCash => MoneyMath.Round(OpeningFloat + CashSales - Payouts);

    public decimal Variance => MoneyMath.Round((CountedCash ?? 0m) - ExpectedCash);

    public void Close(
        DateTimeOffset at,
        decimal cash,
        decimal card,
        decimal mobile,
        decimal payouts,
        decimal countedCash,
        string? note)
    {
        if (ClosedAt is not null)
        {
            throw new DomainConflictException("This shift is already closed.");
        }

        CashSales = cash;
        CardSales = card;
        MobileSales = mobile;
        Payouts = payouts;
        CountedCash = MoneyMath.Round(countedCash);
        ClosedAt = at;
        Note = string.IsNullOrWhiteSpace(note) ? Note : note.Trim();
    }
}
