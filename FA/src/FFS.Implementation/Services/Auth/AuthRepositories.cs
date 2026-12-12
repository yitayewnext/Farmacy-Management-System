using FFS.Implementation.Interfaces.Auth;
using FFS.Infrastructure.Models.Auth;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Auth;

public sealed class UserAccountRepository(FFSDbContext db) : IUserAccountRepository
{
    public async Task<AppUser?> FindByIdAsync(
        Guid id,
        bool withBranch = false,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Users.AsQueryable();
        if (withBranch)
        {
            query = query.Include(x => x.Branch);
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public async Task<AppUser?> FindByEmailAsync(
        string email,
        bool withBranch = false,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Users.AsQueryable();
        if (withBranch)
        {
            query = query.Include(x => x.Branch);
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Email == email, cancellationToken);
    }

    public async Task<(IReadOnlyList<AppUser> Items, int Total)> SearchAsync(
        string? search,
        string? status,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Users
            .AsNoTracking()
            .Include(x => x.Branch)
            .Where(x => !x.IsArchived);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.Name.Contains(term) ||
                x.Email.Contains(term) ||
                x.Code.Contains(term) ||
                x.Phone.Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(x => x.Status == status);
        }

        if (branchId is { } id)
        {
            query = query.Where(x => x.BranchId == id);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderBy(x => x.Name)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<int> CountAsync(CancellationToken cancellationToken = default) =>
        db.Users.CountAsync(cancellationToken);

    public Task<bool> AnyAsync(CancellationToken cancellationToken = default) =>
        db.Users.AnyAsync(cancellationToken);

    public Task<bool> EmailExistsAsync(
        string email,
        Guid? excludeUserId = null,
        CancellationToken cancellationToken = default) =>
        db.Users.AnyAsync(
            x => x.Email == email && (excludeUserId == null || x.Id != excludeUserId),
            cancellationToken);

    public Task<int> CountActiveSuperAdminsExceptAsync(
        Guid userId,
        CancellationToken cancellationToken = default) =>
        db.Users.CountAsync(
            x => x.Id != userId &&
                 x.RoleCode == SystemRoles.SuperAdmin &&
                 x.Status == StaffStatuses.Active &&
                 !x.IsArchived,
            cancellationToken);

    public void Add(AppUser user) => db.Users.Add(user);

    public async Task<RefreshToken?> FindRefreshTokenAsync(
        string tokenHash,
        bool withUserAndBranch = false,
        bool tracking = true,
        CancellationToken cancellationToken = default)
    {
        var query = db.RefreshTokens.AsQueryable();
        if (withUserAndBranch)
        {
            query = query
                .Include(x => x.User)
                .ThenInclude(x => x.Branch);
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.TokenHash == tokenHash, cancellationToken);
    }

    public async Task<IReadOnlyList<RefreshToken>> ListActiveRefreshTokensAsync(
        Guid userId,
        CancellationToken cancellationToken = default) =>
        await db.RefreshTokens
            .Where(x => x.UserId == userId && x.RevokedAt == null)
            .ToListAsync(cancellationToken);

    public void AddRefreshToken(RefreshToken token) => db.RefreshTokens.Add(token);

    public async Task<IReadOnlyList<TwoFactorRecoveryCode>> ListRecoveryCodesAsync(
        Guid userId,
        bool unusedOnly = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.RecoveryCodes.Where(x => x.UserId == userId);
        if (unusedOnly)
        {
            query = query.Where(x => x.UsedAt == null);
        }

        return await query.ToListAsync(cancellationToken);
    }

    public void AddRecoveryCode(TwoFactorRecoveryCode code) => db.RecoveryCodes.Add(code);

    public void RemoveRecoveryCodes(IEnumerable<TwoFactorRecoveryCode> codes) =>
        db.RecoveryCodes.RemoveRange(codes);

    public void AddLoginEvent(LoginEvent loginEvent) => db.LoginEvents.Add(loginEvent);

    public async Task<(IReadOnlyList<LoginEvent> Items, int Total)> ListLoginEventsAsync(
        Guid userId,
        string email,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.LoginEvents.AsNoTracking()
            .Where(x => x.UserId == userId || (x.UserId == null && x.Email == email));

        return (
            await query.OrderByDescending(x => x.OccurredAt).ThenBy(x => x.Id)
                .Skip(skip).Take(take).ToListAsync(cancellationToken),
            await query.CountAsync(cancellationToken));
    }

    public Task<AppUser?> FindByActivationTokenAsync(
        string tokenHash,
        CancellationToken cancellationToken = default) =>
        db.Users.FirstOrDefaultAsync(x => x.ActivationTokenHash == tokenHash, cancellationToken);
}

public sealed class RolePermissionRepository(FFSDbContext db) : IRolePermissionRepository
{
    public async Task<IReadOnlyList<RolePermissionOverride>> ListAsync(
        IReadOnlyCollection<string>? roleCodes = null,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.RolePermissionOverrides.AsQueryable();
        if (roleCodes is { Count: > 0 })
        {
            query = query.Where(x => roleCodes.Contains(x.RoleCode));
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.ToListAsync(cancellationToken);
    }

    public void Add(RolePermissionOverride item) => db.RolePermissionOverrides.Add(item);

    public void RemoveRange(IEnumerable<RolePermissionOverride> items) =>
        db.RolePermissionOverrides.RemoveRange(items);
}

public sealed class RegistrationRequestRepository(FFSDbContext db)
    : IRegistrationRequestRepository
{
    public async Task<RegistrationRequest?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.RegistrationRequests.AsQueryable();
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public Task<bool> HasPendingForEmailAsync(
        string email,
        CancellationToken cancellationToken = default) =>
        db.RegistrationRequests.AnyAsync(
            x => x.Email == email && x.Status == "Pending",
            cancellationToken);

    public async Task<(IReadOnlyList<RegistrationRequest> Items, int Total)> ListAsync(
        string? status,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.RegistrationRequests.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(x => x.Status == status);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public void Add(RegistrationRequest request) => db.RegistrationRequests.Add(request);
}
