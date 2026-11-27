using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using FFS.Shared.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

[Authorize]
public sealed class FilesController(IFileService files) : ApiControllerBase
{
    [HttpPost]
    [Consumes("multipart/form-data")]
    public async Task<ActionResult<ApiResponse<StoredFileDto>>> Upload(
        IFormFile file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            throw new ValidationAppException("file", "Choose a file to upload.");
        }

        await using var stream = file.OpenReadStream();
        var stored = await files.UploadAsync(
            file.FileName, file.ContentType, file.Length, stream, cancellationToken);

        return Envelope(stored, "File uploaded.");
    }

    [HttpGet]
    public async Task<ActionResult<ApiResponse<PagedResult<StoredFileDto>>>> List(
        [FromQuery] PageRequest page,
        [FromQuery] string? search,
        CancellationToken cancellationToken) =>
        Envelope(await files.ListAsync(page, search, cancellationToken));

    [HttpGet("{id:guid}/content")]
    public async Task<IActionResult> Download(Guid id, CancellationToken cancellationToken)
    {
        var download = await files.DownloadAsync(id, cancellationToken);
        return File(download.Content, download.File.ContentType, download.File.FileName);
    }

    [HttpDelete("{id:guid}")]
    public async Task<ActionResult<ApiResponse<object?>>> Delete(
        Guid id,
        CancellationToken cancellationToken)
    {
        await files.DeleteAsync(id, cancellationToken);
        return Acknowledged("File deleted.");
    }
}
