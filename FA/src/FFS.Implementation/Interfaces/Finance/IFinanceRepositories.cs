using FFS.Infrastructure.Models.Finance;
using FFS.Infrastructure.Models.Procurement;

namespace FFS.Implementation.Interfaces.Finance;

public sealed record SupplierCreditRow(
    Guid SupplierId,
    int Quantity,
    decimal UnitValue);

public sealed record SupplierPaymentRow(
    Guid SupplierId,
    decimal Amount);

public sealed record PaymentSnapshotRow(
    decimal Amount,
    string Method);

public sealed record ClaimSnapshotRow(
    decimal Claimed,
    decimal Approved,
    string Status);

public sealed record RefundSnapshotRow(
    decimal Refund,
    string RefundMethod);

public sealed record ExpenseSnapshotRow(
    decimal Amount,
    string Method);

public sealed record ShiftSnapshotRow(
    decimal OpeningFloat,
    decimal CashSales,
    decimal CardSales,
    decimal MobileSales,
    decimal Payouts,
    decimal? CountedCash,
    DateTimeOffset? ClosedAt);

public sealed record DayCloseInputs(
    IReadOnlyList<decimal> InvoiceSubtotals,
    IReadOnlyList<PaymentSnapshotRow> Payments,
    IReadOnlyList<ClaimSnapshotRow> Claims,
    IReadOnlyList<RefundSnapshotRow> Returns,
    IReadOnlyList<ExpenseSnapshotRow> Expenses,
    IReadOnlyList<decimal> SupplierPaymentAmounts,
    IReadOnlyList<ShiftSnapshotRow> Shifts);

public interface IExpenseRepository
{
    Task<(IReadOnlyList<Expense> Items, int Total)> ListPagedAsync(
        Guid? branchId,
        DateOnly? from,
        DateOnly? to,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    void Add(Expense expense);
}

public interface ISupplierPaymentRepository
{
    Task<(IReadOnlyList<SupplierPayment> Items, int Total)> ListPagedAsync(
        Guid? supplierId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    void Add(SupplierPayment payment);
}

public interface IDayCloseRepository
{
    Task<(IReadOnlyList<DayClose> Items, int Total)> ListPagedAsync(
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<DayClose?> FindByDateAsync(
        Guid branchId,
        DateOnly businessDate,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<DayClose?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(DayClose close);
}

public interface IFinanceQuery
{
    Task<IReadOnlyList<GoodsReceipt>> ReceiptsAsync(
        IReadOnlyCollection<Guid> supplierIds,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<SupplierCreditRow>> CreditsAsync(
        IReadOnlyCollection<Guid> supplierIds,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<SupplierPaymentRow>> SupplierPaymentsAsync(
        IReadOnlyCollection<Guid> supplierIds,
        CancellationToken cancellationToken = default);

    Task<DayCloseInputs> DayCloseInputsAsync(
        DateOnly businessDate,
        Guid branchId,
        bool includeSupplierPayments,
        CancellationToken cancellationToken = default);
}
