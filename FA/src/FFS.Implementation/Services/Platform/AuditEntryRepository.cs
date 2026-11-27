using FFS.Implementation.Interfaces.Platform;
using FFS.Infrastructure.Models.Platform;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Platform;

public sealed class AuditEntryRepository(FFSDbContext db) : IAuditEntryRepository
{
    public void Add(AuditEntry entry) => db.AuditEntries.Add(entry);

    public async Task<(IReadOnlyList<AuditEntry> Items, int Total)> ListAsync(
        AuditFilter filter,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = Filtered(filter);
        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.OccurredAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public async Task<IReadOnlyList<AuditEntry>> ListAllAsync(
        AuditFilter filter,
        CancellationToken cancellationToken = default) =>
        await Filtered(filter)
            .OrderByDescending(x => x.OccurredAt)
            .ToListAsync(cancellationToken);

    private IQueryable<AuditEntry> Filtered(AuditFilter filter)
    {
        var query = db.AuditEntries.AsNoTracking().AsQueryable();

        if (filter.BranchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        if (filter.From is { } start)
        {
            var startAt = new DateTimeOffset(start.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
            query = query.Where(x => x.OccurredAt >= startAt);
        }

        if (filter.To is { } end)
        {
            var endAt = new DateTimeOffset(end.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
            query = query.Where(x => x.OccurredAt < endAt);
        }

        if (!string.IsNullOrWhiteSpace(filter.Category))
        {
            var code = filter.Category.Trim().ToLower();
            query = query.Where(x => x.Category.ToLower() == code);
        }

        if (!string.IsNullOrWhiteSpace(filter.Severity))
        {
            var code = filter.Severity.Trim().ToLower();
            query = query.Where(x => x.Severity.ToLower() == code);
        }

        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var needle = filter.Search.Trim().ToLower();
            query = query.Where(x =>
                x.ActorName.ToLower().Contains(needle) ||
                x.ActorRole.ToLower().Contains(needle) ||
                x.Action.ToLower().Contains(needle) ||
                x.Entity.ToLower().Contains(needle) ||
                x.Detail.ToLower().Contains(needle) ||
                x.Reference.ToLower().Contains(needle));
        }

        return query;
    }
}
