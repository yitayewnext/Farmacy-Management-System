using FFS.Infrastructure.Models.Auth;
using FFS.Infrastructure.Models.Platform;

namespace FFS.Implementation.Interfaces.Auth;

/// <summary>
/// Staff account aggregate: identity, credentials, sessions and second factors.
/// </summary>
public interface IUserAccountRepository
{
    Task<AppUser?> FindByIdAsync(
        Guid id,
        bool withBranch = false,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<AppUser?> FindByEmailAsync(
        string email,
        bool withBranch = false,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<(IReadOnlyList<AppUser> Items, int Total)> SearchAsync(
        string? search,
        string? status,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<int> CountAsync(CancellationToken cancellationToken = default);

    Task<bool> AnyAsync(CancellationToken cancellationToken = default);

    Task<bool> EmailExistsAsync(
        string email,
        Guid? excludeUserId = null,
        CancellationToken cancellationToken = default);

    Task<int> CountActiveSuperAdminsExceptAsync(
        Guid userId,
        CancellationToken cancellationToken = default);

    void Add(AppUser user);

    Task<RefreshToken?> FindRefreshTokenAsync(
        string tokenHash,
        bool withUserAndBranch = false,
        bool tracking = true,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<RefreshToken>> ListActiveRefreshTokensAsync(
        Guid userId,
        CancellationToken cancellationToken = default);

    void AddRefreshToken(RefreshToken token);

    Task<IReadOnlyList<TwoFactorRecoveryCode>> ListRecoveryCodesAsync(
        Guid userId,
        bool unusedOnly = false,
        CancellationToken cancellationToken = default);

    void AddRecoveryCode(TwoFactorRecoveryCode code);

    void RemoveRecoveryCodes(IEnumerable<TwoFactorRecoveryCode> codes);

    void AddLoginEvent(LoginEvent loginEvent);

    /// <summary>Sign-in attempts for one account, newest first. Older failures carry only the email.</summary>
    Task<(IReadOnlyList<LoginEvent> Items, int Total)> ListLoginEventsAsync(
        Guid userId,
        string email,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<AppUser?> FindByActivationTokenAsync(
        string tokenHash,
        CancellationToken cancellationToken = default);
}

public interface IRolePermissionRepository
{
    Task<IReadOnlyList<RolePermissionOverride>> ListAsync(
        IReadOnlyCollection<string>? roleCodes = null,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(RolePermissionOverride item);

    void RemoveRange(IEnumerable<RolePermissionOverride> items);
}

public interface IRegistrationRequestRepository
{
    Task<RegistrationRequest?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<bool> HasPendingForEmailAsync(
        string email,
        CancellationToken cancellationToken = default);

    Task<(IReadOnlyList<RegistrationRequest> Items, int Total)> ListAsync(
        string? status,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    void Add(RegistrationRequest request);
}
