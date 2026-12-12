using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using FFS.Shared.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

[Authorize(Policy = ApiPolicies.SuperAdmin)]
public sealed class BackupController(IBackupService backup) : ApiControllerBase
{
    private const long MaxRestoreBytes = 512L * 1024 * 1024;

    /// <summary>Loads an exported file. Only a workspace that has just been set up accepts one.</summary>
    [HttpPost("restore")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxRestoreBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRestoreBytes)]
    public async Task<ActionResult<ApiResponse<RestoreResultDto>>> Restore(
        IFormFile file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            throw new ValidationAppException("file", "Choose a backup file.");
        }

        await using var content = file.OpenReadStream();
        return Envelope(await backup.RestoreAsync(content, cancellationToken), "Workspace restored. Sign in again.");
    }

    [HttpGet("preview")]
    public async Task<ActionResult<ApiResponse<BackupPreviewDto>>> Preview(
        CancellationToken cancellationToken) =>
        Envelope(await backup.PreviewAsync(cancellationToken));

    [HttpGet("export")]
    public async Task<IActionResult> Export(CancellationToken cancellationToken)
    {
        var export = await backup.ExportAsync(cancellationToken);
        return File(export.Content, export.ContentType, export.FileName);
    }
}
