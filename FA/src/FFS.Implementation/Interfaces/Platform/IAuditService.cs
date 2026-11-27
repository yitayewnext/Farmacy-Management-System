using FFS.Implementation.DTOs.Platform;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Platform;

public interface IAuditService
{
    Task<PagedResult<AuditEntryDto>> ListAsync(
        PageRequest page,
        DateOnly? from,
        DateOnly? to,
        string? category,
        string? severity,
        string? search,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<AuditExportDto> ExportAsync(
        DateOnly? from,
        DateOnly? to,
        string? category,
        string? severity,
        string? search,
        Guid? branchId,
        CancellationToken cancellationToken);
}
