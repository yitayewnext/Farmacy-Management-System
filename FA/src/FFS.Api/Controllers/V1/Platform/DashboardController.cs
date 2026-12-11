using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

[Authorize]
public sealed class DashboardController(IDashboardService dashboard) : ApiControllerBase
{
    /// <summary>Home-page figures for the caller's branch (or <paramref name="branchId"/> for a Super Admin).</summary>
    [HttpGet("summary")]
    public async Task<ActionResult<ApiResponse<DashboardSummaryDto>>> Summary(
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await dashboard.GetSummaryAsync(branchId, cancellationToken));
}
