using FFS.Implementation.DTOs.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public interface IReportExportService
{
    /// <summary>Report names accepted by <see cref="ExportAsync"/>.</summary>
    static readonly IReadOnlyList<string> Reports = ["sales", "movement", "margins", "expiry", "controlled"];

    Task<ReportExportDto> ExportAsync(
        string report,
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken);
}
