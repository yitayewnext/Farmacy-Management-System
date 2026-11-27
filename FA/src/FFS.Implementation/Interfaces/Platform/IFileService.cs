using FFS.Implementation.DTOs.Platform;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Platform;

public interface IFileService
{
    Task<StoredFileDto> UploadAsync(
        string fileName,
        string contentType,
        long length,
        Stream content,
        CancellationToken cancellationToken);

    Task<PagedResult<StoredFileDto>> ListAsync(
        PageRequest page,
        string? search,
        CancellationToken cancellationToken);

    Task<FileDownloadDto> DownloadAsync(Guid id, CancellationToken cancellationToken);

    Task DeleteAsync(Guid id, CancellationToken cancellationToken);
}
