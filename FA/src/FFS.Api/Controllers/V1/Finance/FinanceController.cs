using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Finance;
using FFS.Implementation.Interfaces.Finance;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Finance;

[Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
public sealed class FinanceController(IFinanceService finance) : ApiControllerBase
{
    [HttpGet("expenses")]
    public async Task<ActionResult<ApiResponse<PagedResult<ExpenseDto>>>> ListExpenses(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? branchId,
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        CancellationToken cancellationToken) =>
        Envelope(await finance.ListExpensesAsync(page, branchId, from, to, cancellationToken));

    [HttpPost("expenses")]
    public async Task<ActionResult<ApiResponse<ExpenseDto>>> CreateExpense(
        [FromBody] ExpenseRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await finance.CreateExpenseAsync(request, cancellationToken), "Expense recorded.");

    [HttpGet("supplier-payments")]
    public async Task<ActionResult<ApiResponse<PagedResult<SupplierPaymentDto>>>> ListSupplierPayments(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? supplierId,
        CancellationToken cancellationToken) =>
        Envelope(await finance.ListSupplierPaymentsAsync(page, supplierId, cancellationToken));

    [HttpPost("suppliers/{supplierId:guid}/payments")]
    public async Task<ActionResult<ApiResponse<SupplierPaymentDto>>> CreateSupplierPayment(
        Guid supplierId,
        [FromBody] SupplierPaymentRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await finance.CreateSupplierPaymentAsync(supplierId, request, cancellationToken), "Supplier payment recorded.");

    [HttpGet("payables")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<SupplierLedgerDto>>>> Payables(
        [FromQuery] string? search,
        CancellationToken cancellationToken) =>
        Envelope(await finance.GetPayablesAsync(search, cancellationToken));

    [HttpGet("day-closes")]
    public async Task<ActionResult<ApiResponse<PagedResult<DayCloseDto>>>> ListDayCloses(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await finance.ListDayClosesAsync(page, branchId, cancellationToken));

    [HttpGet("day-closes/preview")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageDrawer)]
    public async Task<ActionResult<ApiResponse<DayCloseDto>>> PreviewDayClose(
        [FromQuery] DateOnly businessDate,
        [FromQuery] decimal? countedCash,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await finance.PreviewDayCloseAsync(businessDate, countedCash, branchId, cancellationToken));

    [HttpPost("day-closes")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageDrawer)]
    public async Task<ActionResult<ApiResponse<DayCloseDto>>> CloseDay(
        [FromBody] CloseDayRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await finance.CloseDayAsync(request, cancellationToken), "Business day closed.");

    [HttpPost("day-closes/{id:guid}/reopen")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageDrawer)]
    public async Task<ActionResult<ApiResponse<DayCloseDto>>> ReopenDay(
        Guid id,
        [FromBody] ReopenDayRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await finance.ReopenDayAsync(id, request, cancellationToken), "Business day reopened.");
}
