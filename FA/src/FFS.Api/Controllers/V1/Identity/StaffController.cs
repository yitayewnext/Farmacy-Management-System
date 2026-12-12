using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Auth;
using FFS.Implementation.DTOs.Core;
using FFS.Implementation.Interfaces.Auth;
using FFS.Implementation.Interfaces.Core;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Identity;

[Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageStaff)]
public sealed class StaffController(IStaffService staff, IAuthService auth) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ApiResponse<PagedResult<StaffDto>>>> List(
        [FromQuery] PageRequest page,
        [FromQuery] string? search,
        [FromQuery] string? status,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await staff.ListAsync(page, search, status, branchId, cancellationToken));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ApiResponse<StaffDto>>> Get(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await staff.GetAsync(id, cancellationToken));

    [HttpPost]
    public async Task<ActionResult<ApiResponse<StaffCreatedDto>>> Create(
        [FromBody] CreateStaffRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await staff.CreateAsync(request, cancellationToken), "Staff account created.");

    /// <summary>Sends a new activation link, or issues a temporary password when email is not configured.</summary>
    [HttpPost("{id:guid}/invitation")]
    public async Task<ActionResult<ApiResponse<StaffCreatedDto>>> Invite(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await staff.InviteAsync(id, cancellationToken), "Invitation renewed.");

    [HttpGet("{id:guid}/login-events")]
    public async Task<ActionResult<ApiResponse<PagedResult<LoginEventDto>>>> LoginEvents(
        Guid id,
        [FromQuery] PageRequest page,
        CancellationToken cancellationToken) =>
        Envelope(await auth.LoginHistoryAsync(id, page, cancellationToken));

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<ApiResponse<StaffDto>>> Update(
        Guid id,
        [FromBody] UpdateStaffRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await staff.UpdateAsync(id, request, cancellationToken), "Staff account updated.");

    [HttpPost("{id:guid}/status")]
    public async Task<ActionResult<ApiResponse<StaffDto>>> SetStatus(
        Guid id,
        [FromBody] SetStaffStatusRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await staff.SetStatusAsync(id, request, cancellationToken), "Status updated.");

    [HttpPost("{id:guid}/renew-license")]
    public async Task<ActionResult<ApiResponse<StaffDto>>> RenewLicense(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await staff.RenewLicenseAsync(id, cancellationToken), "Licence renewal recorded.");
}
