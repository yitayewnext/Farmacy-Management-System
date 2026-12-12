using FFS.Implementation.Interfaces.Jobs;
using FFS.Infrastructure.DataContexts;
using FFS.Infrastructure.Models.Core;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;

namespace FFS.Implementation.Services.Jobs;

public sealed class JobStore(FFSDbContext db) : IJobStore
{
    public async Task<IReadOnlyList<Branch>> ActiveBranchesAsync(CancellationToken cancellationToken) =>
        await db.Branches.AsNoTracking().Where(x => !x.IsArchived).ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<Notification>> NotificationsAsync(CancellationToken cancellationToken) =>
        await db.Notifications.ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<Notification>> RaisedSinceAsync(
        DateTimeOffset since, CancellationToken cancellationToken) =>
        await db.Notifications.AsNoTracking()
            .Where(x => x.ResolvedAt == null && x.RaisedAt >= since)
            .ToListAsync(cancellationToken);

    public void Add(Notification notification) => db.Notifications.Add(notification);

    public async Task<IReadOnlyList<DigestRecipient>> RecipientsAsync(CancellationToken cancellationToken)
    {
        var users = await db.Users.AsNoTracking()
            .Where(x => x.Status == StaffStatuses.Active && !x.IsArchived && x.Email != "")
            .ToListAsync(cancellationToken);
        var preferences = await db.UserPreferences.AsNoTracking()
            .ToDictionaryAsync(x => x.UserId, cancellationToken);
        return users.Select(x => new DigestRecipient(x, preferences.GetValueOrDefault(x.Id))).ToList();
    }

    public Task<int> DeleteAuditBeforeAsync(DateTimeOffset cutoff, CancellationToken cancellationToken) =>
        db.AuditEntries
            .Where(x => x.OccurredAt < cutoff && x.Category != AuditCategories.Controlled)
            .ExecuteDeleteAsync(cancellationToken);

    public async Task<int> DeleteHistoryBeforeAsync(DateTimeOffset cutoff, CancellationToken cancellationToken) =>
        await db.Notifications.Where(x => x.ResolvedAt < cutoff).ExecuteDeleteAsync(cancellationToken) +
        await db.JobRuns.Where(x => x.StartedAt < cutoff).ExecuteDeleteAsync(cancellationToken);
}
