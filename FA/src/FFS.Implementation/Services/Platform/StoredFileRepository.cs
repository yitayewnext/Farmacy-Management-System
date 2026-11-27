using FFS.Implementation.Interfaces.Platform;
using FFS.Infrastructure.Models.Platform;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Platform;

public sealed class StoredFileRepository(FFSDbContext db) : IStoredFileRepository
{
    public async Task<StoredFile?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.StoredFiles.AsQueryable();
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public async Task<(IReadOnlyList<StoredFile> Items, int Total)> ListAsync(
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.StoredFiles.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var needle = search.Trim().ToLower();
            query = query.Where(x => x.FileName.ToLower().Contains(needle));
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.UploadedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public void Add(StoredFile file) => db.StoredFiles.Add(file);

    public void Remove(StoredFile file) => db.StoredFiles.Remove(file);
}
