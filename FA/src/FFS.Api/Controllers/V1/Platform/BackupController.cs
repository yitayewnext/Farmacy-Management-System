using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

[Authorize(Policy = ApiPolicies.SuperAdmin)]
public sealed class BackupController(IBackupService backup) : ApiControllerBase
{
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
