using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Auth;
using FFS.Implementation.Interfaces.Auth;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Identity;

[Route("api/v1/auth")]
public sealed class AuthController(
    IAuthService auth,
    ICurrentUserService currentUser) : ApiControllerBase
{
    [HttpGet("bootstrap/status")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<BootstrapStatusDto>>> BootstrapStatus(
        CancellationToken cancellationToken) =>
        Envelope(await auth.GetBootstrapStatusAsync(cancellationToken));

    [HttpPost("bootstrap")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<AuthSessionDto>>> Bootstrap(
        [FromBody] BootstrapRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await auth.BootstrapAsync(request, ClientIp, ClientAgent, cancellationToken));

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<LoginResponse>>> Login(
        [FromBody] LoginRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await auth.LoginAsync(request, ClientIp, ClientAgent, cancellationToken));

    [HttpPost("login/two-factor")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<AuthSessionDto>>> VerifyTwoFactor(
        [FromBody] TwoFactorLoginRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await auth.VerifyTwoFactorAsync(request, ClientIp, ClientAgent, cancellationToken));

    [HttpPost("refresh")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<AuthSessionDto>>> Refresh(
        [FromBody] RefreshSessionRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await auth.RefreshAsync(request.RefreshToken, ClientIp, ClientAgent, cancellationToken));

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<object?>>> Logout(
        [FromBody] LogoutRequest request,
        CancellationToken cancellationToken)
    {
        await auth.LogoutAsync(request.RefreshToken, cancellationToken);
        return Acknowledged("Signed out.");
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<ApiResponse<UserProfileDto>>> Me(CancellationToken cancellationToken) =>
        Envelope(await auth.GetProfileAsync(currentUser.RequireUserId(), cancellationToken));

    [HttpGet("me/login-events")]
    [Authorize]
    public async Task<ActionResult<ApiResponse<PagedResult<LoginEventDto>>>> MyLoginEvents(
        [FromQuery] PageRequest page,
        CancellationToken cancellationToken) =>
        Envelope(await auth.LoginHistoryAsync(currentUser.RequireUserId(), page, cancellationToken));

    [HttpPost("change-password")]
    [Authorize]
    public async Task<ActionResult<ApiResponse<object?>>> ChangePassword(
        [FromBody] ChangePasswordRequest request,
        CancellationToken cancellationToken)
    {
        await auth.ChangePasswordAsync(currentUser.RequireUserId(), request, cancellationToken);
        return Acknowledged("Password updated.");
    }

    [HttpPost("two-factor/setup")]
    [Authorize]
    public async Task<ActionResult<ApiResponse<TwoFactorSetupDto>>> StartTwoFactorSetup(
        CancellationToken cancellationToken) =>
        Envelope(await auth.StartTwoFactorSetupAsync(currentUser.RequireUserId(), cancellationToken));

    [HttpPost("two-factor/enable")]
    [Authorize]
    public async Task<ActionResult<ApiResponse<TwoFactorEnabledDto>>> EnableTwoFactor(
        [FromBody] EnableTwoFactorRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await auth.EnableTwoFactorAsync(currentUser.RequireUserId(), request, cancellationToken));

    [HttpPost("two-factor/disable")]
    [Authorize]
    public async Task<ActionResult<ApiResponse<object?>>> DisableTwoFactor(
        [FromBody] DisableTwoFactorRequest request,
        CancellationToken cancellationToken)
    {
        await auth.DisableTwoFactorAsync(currentUser.RequireUserId(), request, cancellationToken);
        return Acknowledged("Two-factor authentication disabled.");
    }

    [HttpPost("registrations")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<RegistrationSubmittedDto>>> SubmitRegistration(
        [FromBody] PublicRegistrationRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await auth.SubmitRegistrationAsync(request, cancellationToken));

    [HttpGet("registrations")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageStaff)]
    public async Task<ActionResult<ApiResponse<PagedResult<RegistrationRequestDto>>>> ListRegistrations(
        [FromQuery] PageRequest page,
        [FromQuery] string? status,
        CancellationToken cancellationToken) =>
        Envelope(await auth.ListRegistrationsAsync(page, status, cancellationToken));

    [HttpPost("registrations/{id:guid}/decision")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ManageStaff)]
    public async Task<ActionResult<ApiResponse<RegistrationRequestDto>>> DecideRegistration(
        Guid id,
        [FromBody] RegistrationDecisionRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await auth.DecideRegistrationAsync(
            id, request, currentUser.RequireUserId(), cancellationToken));
}
