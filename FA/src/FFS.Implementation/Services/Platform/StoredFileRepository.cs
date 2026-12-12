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

    public Task<StoredFile?> FindVisibleAsync(
        Guid id,
        FileScope? scope,
        CancellationToken cancellationToken = default) =>
        Visible(scope).FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

    public async Task<ILookup<Guid, string>> PrescriptionNumbersAsync(
        IReadOnlyCollection<Guid> fileIds,
        CancellationToken cancellationToken = default)
    {
        var links = await db.Prescriptions.AsNoTracking()
            .Where(x => x.AttachmentId != null && fileIds.Contains(x.AttachmentId.Value))
            .OrderBy(x => x.Number)
            .Select(x => new { FileId = x.AttachmentId!.Value, x.Number })
            .ToListAsync(cancellationToken);

        return links.ToLookup(x => x.FileId, x => x.Number);
    }

    private IQueryable<StoredFile> Visible(FileScope? scope)
    {
        var files = db.StoredFiles.AsNoTracking();
        return scope is null
            ? files
            : files.Where(file => file.UploadedByUserId == scope.UserId ||
                db.Prescriptions.Any(x => x.AttachmentId == file.Id && x.BranchId == scope.BranchId));
    }

    public async Task<(IReadOnlyList<StoredFile> Items, int Total)> ListAsync(
        FileScope? scope,
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = Visible(scope);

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
