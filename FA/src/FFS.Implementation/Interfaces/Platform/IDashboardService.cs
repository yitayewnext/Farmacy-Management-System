using FFS.Implementation.DTOs.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public interface IDashboardService
{
    Task<DashboardSummaryDto> GetSummaryAsync(Guid? branchId, CancellationToken cancellationToken);
}
