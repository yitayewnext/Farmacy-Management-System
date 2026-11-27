using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Core;
using FFS.Implementation.Interfaces.Core;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Core;

[Authorize]
public sealed class ShiftsController(IShiftService shifts) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ApiResponse<PagedResult<ShiftDto>>>> List(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? branchId,
        [FromQuery] bool openOnly,
        CancellationToken cancellationToken) =>
        Envelope(await shifts.ListAsync(page, branchId, openOnly, cancellationToken));

    [HttpPost]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageDrawer)]
    public async Task<ActionResult<ApiResponse<ShiftDto>>> Open(
        [FromBody] OpenShiftRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await shifts.OpenAsync(request, cancellationToken), "Drawer opened.");

    [HttpPost("{id:guid}/close")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageDrawer)]
    public async Task<ActionResult<ApiResponse<ShiftDto>>> Close(
        Guid id,
        [FromBody] CloseShiftRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await shifts.CloseAsync(id, request, cancellationToken), "Drawer closed.");
}
