using System.ComponentModel.DataAnnotations;
using FFS.Api.Services;
using FFS.Implementation.Interfaces.Core;
using FFS.Shared.Api;
using FFS.Shared.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace FFS.Api.Controllers.V1.Identity;

[Route("api/v1/auth/password-reset")]
[AllowAnonymous]
[EnableRateLimiting("password-reset")]
public sealed class PasswordResetController(
    PasswordResetQueue queue,
    PasswordResetService service,
    IOptions<EmailOptions> options) : ApiControllerBase
{
    [HttpPost("request")]
    public ActionResult<ApiResponse<object?>> RequestReset([FromBody] PasswordResetRequest request)
    {
        if (!options.Value.Enabled)
        {
            throw new BusinessRuleAppException("Email recovery is unavailable. Contact your workspace administrator.");
        }
        if (!queue.TryEnqueue(request.Email))
        {
            throw new BusinessRuleAppException("Password recovery is busy. Try again in a few minutes.");
        }
        return Acknowledged("If an active account uses this address, a recovery link will be sent.");
    }

    [HttpPost("confirm")]
    public async Task<ActionResult<ApiResponse<object?>>> ConfirmReset(
        [FromBody] PasswordResetConfirmation request,
        CancellationToken cancellationToken)
    {
        await service.ResetAsync(request.Token, request.NewPassword, cancellationToken);
        return Acknowledged("Password reset. Sign in with your new password.");
    }
}

/// <summary>The emailed invitation for new staff. Shares the recovery rate limit.</summary>
[Route("api/v1/auth/activation")]
[AllowAnonymous]
[EnableRateLimiting("password-reset")]
public sealed class ActivationController(IStaffService staff) : ApiControllerBase
{
    [HttpPost]
    public async Task<ActionResult<ApiResponse<object?>>> Activate(
        [FromBody] PasswordResetConfirmation request,
        CancellationToken cancellationToken)
    {
        await staff.ActivateAsync(request.Token, request.NewPassword, cancellationToken);
        return Acknowledged("Account activated. Sign in with your new password.");
    }
}

public sealed record PasswordResetRequest([Required, EmailAddress, MaxLength(254)] string Email);

public sealed record PasswordResetConfirmation(
    [Required, MaxLength(2048)] string Token,
    [Required, MinLength(8), MaxLength(128)] string NewPassword);
