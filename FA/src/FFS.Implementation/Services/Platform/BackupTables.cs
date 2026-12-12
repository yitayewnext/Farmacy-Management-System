using System.Reflection;
using FFS.Infrastructure.Models.Auth;
using FFS.Infrastructure.Models.Core;
using FFS.Infrastructure.Models.Platform;
using Microsoft.EntityFrameworkCore.Metadata;

namespace FFS.Implementation.Services.Platform;

/// <summary>
/// Which tables and columns a backup carries. New tables and columns are included automatically, so anything
/// secret must be listed here.
/// </summary>
internal static class BackupTables
{
    // Sign-in state and password hashes stay on the server they belong to. Job runs describe that server too.
    private static readonly HashSet<Type> ExcludedTables =
    [
        typeof(RefreshToken), typeof(TwoFactorRecoveryCode), typeof(RegistrationRequest),
        typeof(LoginEvent), typeof(JobRun)
    ];

    private static readonly HashSet<string> ExcludedUserColumns =
    [
        nameof(AppUser.PasswordHash), nameof(AppUser.PasswordChangedAt), nameof(AppUser.SecurityStamp),
        nameof(AppUser.TwoFactorEnabled), nameof(AppUser.TwoFactorSecret),
        nameof(AppUser.FailedLoginCount), nameof(AppUser.LockoutEnd),
        nameof(AppUser.ActivationTokenHash), nameof(AppUser.ActivationTokenExpiresAt)
    ];

    /// <summary>Tables ordered so that each one follows the tables it references.</summary>
    public static IReadOnlyList<IEntityType> PrincipalsFirst(IModel model)
    {
        var ordered = new List<IEntityType>();
        var seen = new HashSet<IEntityType>();

        // Counters have no references, so put them first here: an export reads them last, after the documents.
        foreach (var type in model.GetEntityTypes()
                     .OrderByDescending(x => x.ClrType == typeof(DocumentSequence) || x.ClrType == typeof(OrganizationSettings))
                     .ThenBy(x => x.ClrType.Name, StringComparer.Ordinal))
        {
            Visit(type);
        }

        return ordered;

        void Visit(IEntityType type)
        {
            if (!seen.Add(type))
            {
                return;
            }

            foreach (var key in type.GetForeignKeys())
            {
                Visit(key.PrincipalEntityType);
            }

            if (!ExcludedTables.Contains(type.ClrType))
            {
                ordered.Add(type);
            }
        }
    }

    public static IReadOnlyList<PropertyInfo> Columns(IEntityType type) =>
        type.GetProperties()
            .Where(x => type.ClrType != typeof(AppUser) || !ExcludedUserColumns.Contains(x.Name))
            .Select(x => x.PropertyInfo ?? throw new InvalidOperationException(
                $"{type.ClrType.Name}.{x.Name} has no CLR property, so a backup cannot carry it."))
            .ToList();
}
