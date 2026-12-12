using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

[Authorize(Policy = ApiPolicies.StockReports)]
public sealed class ReportsController(IReportService reports, IReportExportService exports) : ApiControllerBase
{
    /// <summary>
    /// CSV download of sales, movement, margins, expiry or controlled. Sales and margins need the
    /// financial-reports permission and the controlled register needs controlled oversight.
    /// </summary>
    [HttpGet("export/{report}")]
    public async Task<IActionResult> Export(
        string report,
        [FromQuery] ReportRange range,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken)
    {
        var export = await exports.ExportAsync(report, range, branchId, cancellationToken);
        return File(System.Text.Encoding.UTF8.GetPreamble().Concat(System.Text.Encoding.UTF8.GetBytes(export.Content)).ToArray(),
            export.ContentType, export.FileName);
    }

    [HttpGet("sales")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
    public async Task<ActionResult<ApiResponse<SalesSummaryDto>>> Sales(
        [FromQuery] ReportRange range,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetSalesSummaryAsync(range, branchId, cancellationToken));

    [HttpGet("medicines/{medicineId:guid}/sales")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<MedicineSaleDto>>>> MedicineSales(
        Guid medicineId,
        [FromQuery] ReportRange range,
        [FromQuery] Guid? branchId,
        [FromQuery] int? take,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetMedicineSalesAsync(medicineId, range, branchId, take ?? 20, cancellationToken));

    [HttpGet("movement")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<MovementRowDto>>>> Movement(
        [FromQuery] ReportRange range,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetMovementAsync(range, branchId, cancellationToken));

    [HttpGet("margins")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
    public async Task<ActionResult<ApiResponse<MarginReportDto>>> Margins(
        [FromQuery] ReportRange range,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetMarginsAsync(range, branchId, cancellationToken));

    [HttpGet("margins/medicines")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<MedicineMarginRowDto>>>> MedicineMargins(
        [FromQuery] string? category,
        [FromQuery] ReportRange range,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetMedicineMarginsAsync(category, range, branchId, cancellationToken));

    [HttpGet("expiry")]
    public async Task<ActionResult<ApiResponse<ExpiryReportDto>>> Expiry(
        [FromQuery] ReportRange range,
        [FromQuery] int atRiskDays,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetExpiryReportAsync(range, atRiskDays, branchId, cancellationToken));

    [HttpGet("controlled")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.OverseeControlledDrugs)]
    public async Task<ActionResult<ApiResponse<ControlledReportDto>>> Controlled(
        [FromQuery] ReportRange range,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await reports.GetControlledReportAsync(range, branchId, cancellationToken));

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
        batchNo = DecodeSlashes(batchNo);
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
        Envelope(
            await reports.QuarantineBatchAsync(DecodeSlashes(batchNo), branchId, cancellationToken),
            "Batch quarantined.");

    /// <summary>ASP.NET Core leaves %2F encoded in route values, but manufacturers do print "/" in batch numbers.</summary>
    private static string DecodeSlashes(string batchNo) =>
        batchNo.Replace("%2F", "/", StringComparison.OrdinalIgnoreCase);
}
