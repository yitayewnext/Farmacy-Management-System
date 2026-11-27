using FFS.Implementation.Interfaces.Auth;
using FFS.Implementation.Interfaces.Core;
using FFS.Infrastructure.Models.Auth;
using FFS.Infrastructure.Models.Core;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;

namespace FFS.Implementation.Services.Common;

public static class ServiceHelpers
{
    public static Guid ResolveBranch(ICurrentUserService user, Guid? requested)
    {
        var branchId = requested ?? user.BranchId
            ?? throw new ForbiddenAppException(
                "Select a branch before performing this action. Your account has no branch assigned.");

        if (!user.IsInRole(SystemRoles.SuperAdmin) && user.BranchId != branchId)
        {
            throw new ForbiddenAppException("You can only work with your assigned branch.");
        }

        return branchId;
    }

    /// <summary>
    /// Resolves an optional branch filter. A null result means "all branches"
    /// and is only allowed for Super Admin accounts.
    /// </summary>
    public static Guid? BranchFilter(ICurrentUserService user, Guid? requested)
    {
        if (user.IsInRole(SystemRoles.SuperAdmin))
        {
            return requested;
        }

        var own = user.BranchId ?? throw new ForbiddenAppException(
            "Your account has no branch assigned, so branch data cannot be shown.");

        if (requested is { } id && id != own)
        {
            throw new ForbiddenAppException("You can only view data for your assigned branch.");
        }

        return own;
    }

    public static async Task<Branch> LoadBranchAsync(
        IBranchRepository branches,
        Guid branchId,
        CancellationToken cancellationToken)
    {
        var branch = await branches.FindAsync(branchId, includeArchived: false, cancellationToken: cancellationToken);

        return branch ?? throw new AppNotFoundException("The selected branch was not found.");
    }

    public static async Task<AppUser> LoadUserAsync(
        IUserAccountRepository users,
        Guid userId,
        CancellationToken cancellationToken)
    {
        var user = await users.FindByIdAsync(userId, cancellationToken: cancellationToken);
        return user ?? throw new AppNotFoundException("The staff account was not found.");
    }

    public static async Task<OrganizationSettings> LoadSettingsAsync(
        ISettingsRepository settings,
        CancellationToken cancellationToken)
    {
        var entity = await settings.FindAsync(cancellationToken: cancellationToken);
        return entity ?? throw new AppNotFoundException(
            "The workspace has not been initialised. Run the first-time setup first.");
    }

    public static string GenerateTemporaryPassword(int length = 12)
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
        Span<char> buffer = stackalloc char[length];
        for (var i = 0; i < length; i++)
        {
            buffer[i] = alphabet[System.Security.Cryptography.RandomNumberGenerator.GetInt32(alphabet.Length)];
        }

        return new string(buffer);
    }

    public static string Initials(string name)
    {
        var parts = name.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        return parts.Length switch
        {
            0 => "?",
            1 => parts[0][..1].ToUpperInvariant(),
            _ => string.Concat(parts[0][..1], parts[^1][..1]).ToUpperInvariant()
        };
    }
}
