using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Auth;
using FFS.Implementation.DTOs.Core;
using FFS.Implementation.Interfaces.Core;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace FFS.Api.Controllers.V1.Core;

[Authorize]
public sealed class SettingsController(
    ISettingsService settings,
    ICurrentUserService currentUser,
    IOptions<SupportContactDto> support) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ApiResponse<OrganizationSettingsDto>>> Get(
        CancellationToken cancellationToken) =>
        Envelope(await settings.GetAsync(cancellationToken));

    [HttpGet("support")]
    public ActionResult<ApiResponse<SupportContactDto>> GetSupport() => Envelope(support.Value);

    [HttpPut("pharmacy")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageSettings)]
    public async Task<ActionResult<ApiResponse<OrganizationSettingsDto>>> UpdatePharmacy(
        [FromBody] UpdatePharmacyRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await settings.UpdatePharmacyAsync(request, cancellationToken), "Pharmacy profile saved.");

    [HttpPut("finance")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageSettings)]
    public async Task<ActionResult<ApiResponse<OrganizationSettingsDto>>> UpdateFinance(
        [FromBody] UpdateFinanceRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await settings.UpdateFinanceAsync(request, cancellationToken), "Finance settings saved.");

    [HttpGet("preferences")]
    public async Task<ActionResult<ApiResponse<NotificationPreferencesDto>>> GetPreferences(
        CancellationToken cancellationToken) =>
        Envelope(await settings.GetPreferencesAsync(currentUser.RequireUserId(), cancellationToken));

    [HttpPut("preferences")]
    public async Task<ActionResult<ApiResponse<NotificationPreferencesDto>>> UpdatePreferences(
        [FromBody] UpdatePreferencesRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await settings.UpdatePreferencesAsync(
            currentUser.RequireUserId(), request, cancellationToken));

    [HttpPut("profile")]
    public async Task<ActionResult<ApiResponse<UserProfileDto>>> UpdateProfile(
        [FromBody] UpdateMyProfileRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await settings.UpdateProfileAsync(
            currentUser.RequireUserId(), request, cancellationToken), "Profile saved.");
}
