using FFS.Implementation.DTOs.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public interface ISearchService
{
    Task<IReadOnlyList<SearchGroupDto>> SearchAsync(
        string query,
        CancellationToken cancellationToken);
}
