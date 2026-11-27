using FFS.Implementation.Interfaces.Common;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Common;

public sealed class StaffLookup(FFSDbContext db) : IStaffLookup
{
    public async Task<IReadOnlyDictionary<Guid, string>> NamesAsync(
        IReadOnlyCollection<Guid> userIds,
        CancellationToken cancellationToken = default)
    {
        if (userIds.Count == 0)
        {
            return new Dictionary<Guid, string>();
        }

        return await db.Users
            .AsNoTracking()
            .Where(x => userIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);
    }
}

public sealed class SupplierLookup(FFSDbContext db) : ISupplierLookup
{
    public Task<bool> ExistsAsync(Guid supplierId, CancellationToken cancellationToken = default) =>
        db.Suppliers.AnyAsync(x => x.Id == supplierId, cancellationToken);

    public async Task<IReadOnlyDictionary<Guid, string>> NamesAsync(
        IReadOnlyCollection<Guid> supplierIds,
        CancellationToken cancellationToken = default)
    {
        if (supplierIds.Count == 0)
        {
            return new Dictionary<Guid, string>();
        }

        return await db.Suppliers
            .AsNoTracking()
            .Where(x => supplierIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);
    }
}

public sealed class BranchLookup(FFSDbContext db) : IBranchLookup
{
    public async Task<IReadOnlyDictionary<Guid, string>> NamesAsync(
        IReadOnlyCollection<Guid> branchIds,
        CancellationToken cancellationToken = default)
    {
        if (branchIds.Count == 0)
        {
            return new Dictionary<Guid, string>();
        }

        return await db.Branches
            .AsNoTracking()
            .Where(x => branchIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);
    }
}
