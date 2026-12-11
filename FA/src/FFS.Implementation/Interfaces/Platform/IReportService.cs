using FFS.Implementation.DTOs.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public interface IReportService
{
    Task<IReadOnlyList<MedicineSaleDto>> GetMedicineSalesAsync(
        Guid medicineId,
        ReportRange range,
        Guid? branchId,
        int take,
        CancellationToken cancellationToken);

    Task<SalesSummaryDto> GetSalesSummaryAsync(
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<MovementRowDto>> GetMovementAsync(
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<MarginReportDto> GetMarginsAsync(
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken);

    /// <summary>Per-medicine margins in a category, or across every category when it is blank.</summary>
    Task<IReadOnlyList<MedicineMarginRowDto>> GetMedicineMarginsAsync(
        string? category,
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<ExpiryReportDto> GetExpiryReportAsync(
        ReportRange range,
        int atRiskDays,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<ControlledReportDto> GetControlledReportAsync(
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<BatchMatchDto>> FindBatchesAsync(
        string query,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<string>> GetSoldBatchNumbersAsync(
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<RecallResultDto?> GetRecallAsync(
        string batchNo,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<QuarantineResultDto> QuarantineBatchAsync(
        string batchNo,
        Guid? branchId,
        CancellationToken cancellationToken);
}
