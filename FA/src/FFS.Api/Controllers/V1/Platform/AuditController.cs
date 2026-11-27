using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

[Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ExportAuditLogs)]
public sealed class AuditController(IAuditService audit) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ApiResponse<PagedResult<AuditEntryDto>>>> List(
        [FromQuery] PageRequest page,
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        [FromQuery] string? category,
        [FromQuery] string? severity,
        [FromQuery] string? search,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await audit.ListAsync(page, from, to, category, severity, search, branchId, cancellationToken));

    [HttpGet("export")]
    public async Task<IActionResult> Export(
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        [FromQuery] string? category,
        [FromQuery] string? severity,
        [FromQuery] string? search,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken)
    {
        var export = await audit.ExportAsync(from, to, category, severity, search, branchId, cancellationToken);
        return File(System.Text.Encoding.UTF8.GetBytes(export.Content), export.ContentType, export.FileName);
    }
}
