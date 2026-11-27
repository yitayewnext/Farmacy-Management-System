using FFS.Implementation.DTOs.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public interface IReportService
{
    Task<SalesSummaryDto> GetSalesSummaryAsync(
        int days,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<MovementRowDto>> GetMovementAsync(
        int days,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<MarginReportDto> GetMarginsAsync(
        int days,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<MedicineMarginRowDto>> GetMedicineMarginsAsync(
        string category,
        int days,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<ExpiryReportDto> GetExpiryReportAsync(
        int? days,
        int atRiskDays,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<ControlledReportDto> GetControlledReportAsync(
        int? days,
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
