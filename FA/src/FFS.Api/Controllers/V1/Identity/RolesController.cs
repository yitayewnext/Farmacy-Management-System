using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Core;
using FFS.Implementation.Interfaces.Core;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Identity;

[Authorize]
public sealed class RolesController(IRoleService roles) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<RoleDto>>>> List(
        CancellationToken cancellationToken) =>
        Envelope(await roles.ListAsync(cancellationToken));

    [HttpGet("permissions")]
    public ActionResult<ApiResponse<IReadOnlyList<PermissionDto>>> Permissions() =>
        Envelope(roles.Permissions());

    [HttpPut("{roleCode}/permissions")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageStaff)]
    public async Task<ActionResult<ApiResponse<RoleDto>>> SetPermissions(
        string roleCode,
        [FromBody] SetRolePermissionsRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await roles.SetPermissionsAsync(roleCode, request, cancellationToken), "Permissions updated.");
}
