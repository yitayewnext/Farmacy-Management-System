using System.Reflection;
using System.Text.Json;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Implementation.Services.Common;
using FFS.Infrastructure.DataContexts;
using FFS.Infrastructure.Models.Auth;
using FFS.Infrastructure.Models.Core;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace FFS.Implementation.Services.Platform;

public sealed class WorkspaceRestore(
    FFSDbContext db,
    ICurrentUserService currentUser,
    IAuditWriter audit) : IWorkspaceRestore
{
    // What first-time setup and a first look around leave behind. Any other row means the workspace is in use.
    private static readonly HashSet<Type> SetupTables =
    [
        typeof(AppUser), typeof(Branch), typeof(OrganizationSettings), typeof(DocumentSequence),
        typeof(UserPreference), typeof(NotificationRead), typeof(Notification), typeof(RefreshToken),
        typeof(TwoFactorRecoveryCode), typeof(LoginEvent), typeof(AuditEntry), typeof(JobRun)
    ];

    private static readonly MethodInfo HasRowsMethod =
        typeof(WorkspaceRestore).GetMethod(nameof(HasRowsAsync), BindingFlags.NonPublic | BindingFlags.Static)!;

    public async Task<RestoreResultDto> RestoreAsync(JsonElement snapshot, CancellationToken cancellationToken)
    {
        var (takenAt, records) = Read(snapshot);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await EnsureNewWorkspaceAsync(cancellationToken);

        var userId = currentUser.RequireUserId();
        var caller = await db.Users.AsNoTracking().SingleAsync(x => x.Id == userId, cancellationToken);
        var recoveryCodes = await db.RecoveryCodes.AsNoTracking()
            .Where(x => x.UserId == userId).ToListAsync(cancellationToken);

        var staff = records.OfType<AppUser>().ToList();
        var owner = staff.FirstOrDefault(x =>
            string.Equals(x.Email, caller.Email, StringComparison.OrdinalIgnoreCase) &&
            x is { RoleCode: SystemRoles.SuperAdmin, Status: StaffStatuses.Active, IsArchived: false });
        if (owner is null)
        {
            // Otherwise nobody could sign in afterwards: the file has no passwords.
            throw new ValidationAppException("file",
                "Your email does not belong to an active Super Admin in this backup. " +
                "Set up the new workspace with the email of one of them, then restore.");
        }

        foreach (var member in staff.Where(x => x != owner && x.Status == StaffStatuses.Active))
        {
            member.Status = StaffStatuses.Invited;
        }

        owner.PasswordHash = caller.PasswordHash;
        owner.PasswordChangedAt = caller.PasswordChangedAt;
        owner.TwoFactorEnabled = caller.TwoFactorEnabled;
        owner.TwoFactorSecret = caller.TwoFactorSecret;

        await ClearSetupAsync(cancellationToken);

        db.ChangeTracker.Clear();
        db.PreserveAuditFields = true;
        try
        {
            db.AddRange(records);
            foreach (var code in recoveryCodes)
            {
                db.RecoveryCodes.Add(new TwoFactorRecoveryCode
                {
                    UserId = owner.Id, CodeHash = code.CodeHash, UsedAt = code.UsedAt
                });
            }

            audit.Write("Backup restored", "Workspace", OrganizationSettings.SingletonId.ToString(),
                $"{records.Count} records were restored from the backup taken {takenAt.UtcDateTime:yyyy-MM-dd HH:mm} UTC.",
                AuditCategories.Settings, AuditSeverities.Critical, "backup",
                owner.Id, owner.Name, owner.RoleCode);
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (Exception exception) when (exception is DbUpdateException or InvalidOperationException)
        {
            throw new ValidationAppException("file",
                "The records in this backup do not fit together, so nothing was restored. The file may have been edited.");
        }
        finally
        {
            db.PreserveAuditFields = false;
        }

        await transaction.CommitAsync(cancellationToken);

        return new RestoreResultDto
        {
            BackupTakenAt = takenAt,
            TotalRecords = records.Count,
            StaffToInvite = staff.Count(x => x is { Status: StaffStatuses.Invited, IsArchived: false }),
            FilesToCopy = records.OfType<StoredFile>().Count()
        };
    }

    private (DateTimeOffset TakenAt, List<object> Records) Read(JsonElement snapshot)
    {
        try
        {
            if (snapshot.GetProperty(nameof(BackupSnapshotDto.App)).GetString() != BackupSnapshotDto.AppName)
            {
                throw new ValidationAppException("file", "This file is not an FFS backup.");
            }

            var version = snapshot.GetProperty(nameof(BackupSnapshotDto.Version)).GetInt32();
            if (version != BackupSnapshotDto.CurrentVersion)
            {
                throw new ValidationAppException("file", version < BackupSnapshotDto.CurrentVersion
                    ? "This backup is from before restore was supported and is missing some records. Use a SQL Server backup."
                    : "This backup was made by a newer version of FFS. Update this server first.");
            }

            var tables = BackupTables.PrincipalsFirst(db.Model).ToDictionary(x => x.ClrType.Name);
            var records = new List<object>();
            foreach (var section in snapshot.GetProperty(nameof(BackupSnapshotDto.Sections)).EnumerateArray())
            {
                var label = section.GetProperty(nameof(BackupSectionDto.Label)).GetString() ?? string.Empty;
                if (!tables.Remove(label, out var table))
                {
                    throw new ValidationAppException("file", $"This backup has a section this version cannot read: {label}.");
                }

                var columns = BackupTables.Columns(table).ToDictionary(x => x.Name);
                var rows = section.GetProperty(nameof(BackupSectionDto.Records));
                if (rows.GetArrayLength() != section.GetProperty(nameof(BackupSectionDto.Count)).GetInt32())
                {
                    throw new ValidationAppException("file", $"The {label} section is incomplete.");
                }

                foreach (var row in rows.EnumerateArray())
                {
                    var record = Activator.CreateInstance(table.ClrType, nonPublic: true)!;
                    foreach (var value in row.EnumerateObject())
                    {
                        if (!columns.TryGetValue(value.Name, out var column))
                        {
                            throw new ValidationAppException("file",
                                $"This backup has a field this version cannot read: {label}.{value.Name}.");
                        }

                        column.SetValue(record, value.Value.Deserialize(column.PropertyType));
                    }

                    records.Add(record);
                }
            }

            if (records.Count != snapshot.GetProperty(nameof(BackupSnapshotDto.TotalRecords)).GetInt32())
            {
                throw new ValidationAppException("file", "This backup is incomplete.");
            }

            return (snapshot.GetProperty(nameof(BackupSnapshotDto.ExportedAt)).GetDateTimeOffset(), records);
        }
        catch (Exception exception) when (exception is JsonException or KeyNotFoundException
            or InvalidOperationException or FormatException or ArgumentException)
        {
            throw new ValidationAppException("file", "This is not a backup file, or it is damaged.");
        }
    }

    private async Task EnsureNewWorkspaceAsync(CancellationToken cancellationToken)
    {
        var inUse = await db.Users.CountAsync(cancellationToken) > 1 ||
            await db.Branches.CountAsync(cancellationToken) > 1;

        foreach (var type in db.Model.GetEntityTypes().Select(x => x.ClrType).Where(x => !SetupTables.Contains(x)))
        {
            inUse = inUse || await (Task<bool>)HasRowsMethod.MakeGenericMethod(type).Invoke(null, [db, cancellationToken])!;
        }

        if (inUse)
        {
            throw new BusinessRuleAppException(
                "This workspace already has data. Restore only works in a new workspace, right after first-time setup.");
        }
    }

    private static Task<bool> HasRowsAsync<T>(FFSDbContext db, CancellationToken cancellationToken) where T : class =>
        db.Set<T>().AnyAsync(cancellationToken);

    /// <summary>Removes what setup created. The new server's own audit trail, sign-ins and job runs stay.</summary>
    private async Task ClearSetupAsync(CancellationToken cancellationToken)
    {
        await db.NotificationReads.ExecuteDeleteAsync(cancellationToken);
        await db.Notifications.ExecuteDeleteAsync(cancellationToken);
        await db.UserPreferences.ExecuteDeleteAsync(cancellationToken);
        await db.RecoveryCodes.ExecuteDeleteAsync(cancellationToken);
        await db.RefreshTokens.ExecuteDeleteAsync(cancellationToken);
        await db.Users.ExecuteDeleteAsync(cancellationToken);
        await db.Branches.ExecuteDeleteAsync(cancellationToken);
        await db.Settings.ExecuteDeleteAsync(cancellationToken);
        await db.DocumentSequences.ExecuteDeleteAsync(cancellationToken);
    }
}
