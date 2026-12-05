using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

[Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
public sealed class ReportsController(IReportService reports) : ApiControllerBase
{
    [HttpGet("sales")]
    public async Task<ActionResult<ApiResponse<SalesSummaryDto>>> Sales(
        [FromQuery] int days,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetSalesSummaryAsync(days, branchId, cancellationToken));

    [HttpGet("movement")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<MovementRowDto>>>> Movement(
        [FromQuery] int days,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetMovementAsync(days, branchId, cancellationToken));

    [HttpGet("margins")]
    public async Task<ActionResult<ApiResponse<MarginReportDto>>> Margins(
        [FromQuery] int days,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetMarginsAsync(days, branchId, cancellationToken));

    [HttpGet("margins/medicines")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<MedicineMarginRowDto>>>> MedicineMargins(
        [FromQuery] string category,
        [FromQuery] int days,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetMedicineMarginsAsync(category, days, branchId, cancellationToken));

    [HttpGet("expiry")]
    public async Task<ActionResult<ApiResponse<ExpiryReportDto>>> Expiry(
        [FromQuery] int? days,
        [FromQuery] int atRiskDays,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetExpiryReportAsync(days, atRiskDays, branchId, cancellationToken));

    [HttpGet("controlled")]
    public async Task<ActionResult<ApiResponse<ControlledReportDto>>> Controlled(
        [FromQuery] int? days,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetControlledReportAsync(days, branchId, cancellationToken));

    [HttpGet("recall/batches")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<BatchMatchDto>>>> RecallBatches(
        [FromQuery] string? query,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.FindBatchesAsync(query ?? string.Empty, branchId, cancellationToken));

    [HttpGet("recall/sold-batches")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<string>>>> SoldBatches(
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetSoldBatchNumbersAsync(branchId, cancellationToken));

    [HttpGet("recall/{batchNo}")]
    public async Task<ActionResult<ApiResponse<RecallResultDto>>> Recall(
        string batchNo,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken)
    {
        var result = await reports.GetRecallAsync(batchNo, branchId, cancellationToken);
        return result is null
            ? throw new AppNotFoundException($"Batch '{batchNo}' was not found.")
            : Envelope(result);
    }

    [HttpPost("recall/{batchNo}/quarantine")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ApproveStockAdjustments)]
    public async Task<ActionResult<ApiResponse<QuarantineResultDto>>> Quarantine(
        string batchNo,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.QuarantineBatchAsync(batchNo, branchId, cancellationToken), "Batch quarantined.");
}
