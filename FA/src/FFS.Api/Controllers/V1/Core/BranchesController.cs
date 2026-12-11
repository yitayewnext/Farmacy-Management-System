using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Core;
using FFS.Implementation.Interfaces.Core;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Core;

[Authorize]
public sealed class BranchesController(IBranchService branches) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<BranchDto>>>> List(
        [FromQuery] bool includeArchived,
        CancellationToken cancellationToken) =>
        Envelope(await branches.ListAsync(includeArchived, cancellationToken));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ApiResponse<BranchDto>>> Get(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await branches.GetAsync(id, cancellationToken));

    [HttpPost]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageBranches)]
    public async Task<ActionResult<ApiResponse<BranchDto>>> Create(
        [FromBody] BranchRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await branches.CreateAsync(request, cancellationToken), "Branch created.");

    [HttpPut("{id:guid}")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageBranches)]
    public async Task<ActionResult<ApiResponse<BranchDto>>> Update(
        Guid id,
        [FromBody] BranchRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await branches.UpdateAsync(id, request, cancellationToken), "Branch updated.");

    [HttpPost("{id:guid}/state")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageBranches)]
    public async Task<ActionResult<ApiResponse<BranchDto>>> SetState(
        Guid id,
        [FromBody] SetBranchStateRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await branches.SetStateAsync(id, request, cancellationToken), "Branch state updated.");

    [HttpPost("{id:guid}/archive")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageBranches)]
    public async Task<ActionResult<ApiResponse<BranchDto>>> Archive(Guid id, CancellationToken cancellationToken) =>
        Envelope(await branches.ArchiveAsync(id, cancellationToken), "Branch archived.");
}
