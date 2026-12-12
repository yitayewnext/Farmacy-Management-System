using FFS.Implementation.DTOs.Auth;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Auth;

public interface IAuthService
{
    Task<LoginResponse> LoginAsync(
        LoginRequest request,
        string? ipAddress,
        string? userAgent,
        CancellationToken cancellationToken);

    Task<AuthSessionDto> VerifyTwoFactorAsync(
        TwoFactorLoginRequest request,
        string? ipAddress,
        string? userAgent,
        CancellationToken cancellationToken);

    Task<AuthSessionDto> RefreshAsync(
        string refreshToken,
        string? ipAddress,
        string? userAgent,
        CancellationToken cancellationToken);

    Task LogoutAsync(string refreshToken, CancellationToken cancellationToken);

    Task<UserProfileDto> GetProfileAsync(Guid userId, CancellationToken cancellationToken);

    /// <summary>Callers must already be allowed to see this account: themselves, or a staff manager.</summary>
    Task<PagedResult<LoginEventDto>> LoginHistoryAsync(
        Guid userId,
        PageRequest page,
        CancellationToken cancellationToken);

    Task<BootstrapStatusDto> GetBootstrapStatusAsync(CancellationToken cancellationToken);

    Task<AuthSessionDto> BootstrapAsync(
        BootstrapRequest request,
        string? ipAddress,
        string? userAgent,
        CancellationToken cancellationToken);

    Task ChangePasswordAsync(
        Guid userId,
        ChangePasswordRequest request,
        CancellationToken cancellationToken);

    Task<TwoFactorSetupDto> StartTwoFactorSetupAsync(Guid userId, CancellationToken cancellationToken);

    Task<TwoFactorEnabledDto> EnableTwoFactorAsync(
        Guid userId,
        EnableTwoFactorRequest request,
        CancellationToken cancellationToken);

    Task DisableTwoFactorAsync(
        Guid userId,
        DisableTwoFactorRequest request,
        CancellationToken cancellationToken);

    Task<RegistrationSubmittedDto> SubmitRegistrationAsync(
        PublicRegistrationRequest request,
        CancellationToken cancellationToken);

    Task<PagedResult<RegistrationRequestDto>> ListRegistrationsAsync(
        PageRequest page,
        string? status,
        CancellationToken cancellationToken);

    Task<RegistrationRequestDto> DecideRegistrationAsync(
        Guid requestId,
        RegistrationDecisionRequest request,
        Guid actorUserId,
        CancellationToken cancellationToken);
}
