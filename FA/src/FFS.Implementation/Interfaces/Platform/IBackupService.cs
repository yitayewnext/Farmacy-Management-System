using FFS.Implementation.DTOs.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public interface IBackupService
{
    Task<BackupPreviewDto> PreviewAsync(CancellationToken cancellationToken);

    Task<BackupExportDto> ExportAsync(CancellationToken cancellationToken);

    /// <summary>Takes a snapshot without a signed-in user. Only for background jobs; never expose it to a request.</summary>
    Task<BackupExportDto> CreateAsync(CancellationToken cancellationToken);

    /// <summary>
    /// Loads an exported file into a workspace that has only been set up. Everything is saved or nothing is.
    /// The caller must sign in again afterwards, because their account is replaced by the one in the backup.
    /// </summary>
    Task<RestoreResultDto> RestoreAsync(Stream content, CancellationToken cancellationToken);
}
