using FFS.Implementation.DTOs.Finance;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Finance;

public interface IFinanceService
{
    Task<PagedResult<ExpenseDto>> ListExpensesAsync(
        PageRequest page,
        Guid? branchId,
        DateOnly? from,
        DateOnly? to,
        CancellationToken cancellationToken);

    Task<ExpenseDto> CreateExpenseAsync(
        ExpenseRequest request,
        CancellationToken cancellationToken);

    Task<PagedResult<SupplierPaymentDto>> ListSupplierPaymentsAsync(
        PageRequest page,
        Guid? supplierId,
        CancellationToken cancellationToken);

    Task<SupplierPaymentDto> CreateSupplierPaymentAsync(
        Guid supplierId,
        SupplierPaymentRequest request,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<SupplierLedgerDto>> GetPayablesAsync(
        string? search,
        CancellationToken cancellationToken);

    Task<PagedResult<DayCloseDto>> ListDayClosesAsync(
        PageRequest page,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<DayCloseDto> PreviewDayCloseAsync(
        DateOnly businessDate,
        decimal? countedCash,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<DayCloseDto> CloseDayAsync(
        CloseDayRequest request,
        CancellationToken cancellationToken);

    Task<DayCloseDto> ReopenDayAsync(
        Guid id,
        ReopenDayRequest request,
        CancellationToken cancellationToken);
}
