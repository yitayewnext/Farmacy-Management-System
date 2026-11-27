using FFS.Implementation.DTOs.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public interface IBackupService
{
    Task<BackupPreviewDto> PreviewAsync(CancellationToken cancellationToken);

    Task<BackupExportDto> ExportAsync(CancellationToken cancellationToken);
}
