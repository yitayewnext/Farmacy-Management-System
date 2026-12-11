using FFS.Implementation.Interfaces.Core;
using FFS.Infrastructure.Models.Core;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Core;

public sealed class BranchRepository(FFSDbContext db) : IBranchRepository
{
    public async Task<IReadOnlyList<string>> OpenWorkAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var open = new List<string>();
        void Note(int count, string what)
        {
            if (count > 0) open.Add($"{count} {what}");
        }

        Note(await db.Batches.CountAsync(x => x.BranchId == id && x.QuantityOnHand > 0, cancellationToken),
            "batch(es) holding stock");
        Note(await db.Users.CountAsync(x => x.BranchId == id && !x.IsArchived, cancellationToken),
            "active staff member(s)");
        Note(await db.Shifts.CountAsync(x => x.BranchId == id && x.ClosedAt == null, cancellationToken),
            "open shift(s)");
        Note(await db.PurchaseOrders.CountAsync(x => x.BranchId == id &&
                (x.Status == PurchaseOrderStatuses.Draft || x.Status == PurchaseOrderStatuses.Sent ||
                 x.Status == PurchaseOrderStatuses.Partial), cancellationToken),
            "open purchase order(s)");
        Note(await db.StockTransfers.CountAsync(x => (x.FromBranchId == id || x.ToBranchId == id) &&
                (x.Status == TransferStatuses.Requested || x.Status == TransferStatuses.Approved ||
                 x.Status == TransferStatuses.InTransit), cancellationToken),
            "open transfer(s)");
        Note(await db.Requisitions.CountAsync(x => x.BranchId == id &&
                (x.Status == RequisitionStatuses.Pending || x.Status == RequisitionStatuses.Approved), cancellationToken),
            "open requisition(s)");
        return open;
    }

    public async Task<IReadOnlyList<Branch>> ListAsync(
        bool includeArchived,
        CancellationToken cancellationToken = default)
    {
        var query = db.Branches.AsNoTracking().AsQueryable();
        if (!includeArchived)
        {
            query = query.Where(x => !x.IsArchived);
        }

        return await query
            .OrderBy(x => x.Kind == BranchKinds.Warehouse ? 0 : 1)
            .ThenBy(x => x.Name)
            .ToListAsync(cancellationToken);
    }

    public async Task<Branch?> FindAsync(
        Guid id,
        bool includeArchived = true,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Branches.AsQueryable();
        if (!includeArchived)
        {
            query = query.Where(x => !x.IsArchived);
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public Task<bool> ExistsAsync(Guid id, CancellationToken cancellationToken = default) =>
        db.Branches.AnyAsync(x => x.Id == id && !x.IsArchived, cancellationToken);

    public Task<bool> CodeExistsAsync(
        string code,
        Guid? excludeBranchId = null,
        CancellationToken cancellationToken = default) =>
        db.Branches.AnyAsync(
            x => x.Code == code && (excludeBranchId == null || x.Id != excludeBranchId),
            cancellationToken);

    public void Add(Branch branch) => db.Branches.Add(branch);
}

public sealed class ShiftRepository(FFSDbContext db) : IShiftRepository
{
    public async Task<(IReadOnlyList<StaffShift> Items, int Total)> ListAsync(
        Guid? branchId,
        bool openOnly,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Shifts
            .AsNoTracking()
            .Include(x => x.Staff)
            .Include(x => x.Branch)
            .AsQueryable();

        if (branchId is { } id)
        {
            query = query.Where(x => x.BranchId == id);
        }

        if (openOnly)
        {
            query = query.Where(x => x.ClosedAt == null);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.OpenedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<StaffShift?> FindWithDetailsAsync(
        Guid id,
        CancellationToken cancellationToken = default) =>
        db.Shifts
            .Include(x => x.Staff)
            .Include(x => x.Branch)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

    public Task<bool> HasOpenShiftAsync(
        Guid staffId,
        Guid branchId,
        CancellationToken cancellationToken = default) =>
        db.Shifts.AnyAsync(
            x => x.StaffId == staffId && x.BranchId == branchId && x.ClosedAt == null,
            cancellationToken);

    public void Add(StaffShift shift) => db.Shifts.Add(shift);
}

public sealed class SettingsRepository(FFSDbContext db) : ISettingsRepository
{
    public async Task<OrganizationSettings?> FindAsync(
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Settings.AsQueryable();
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(cancellationToken);
    }

    public void Add(OrganizationSettings settings) => db.Settings.Add(settings);
}

public sealed class UserPreferenceRepository(FFSDbContext db) : IUserPreferenceRepository
{
    public async Task<UserPreference?> FindAsync(
        Guid userId,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.UserPreferences.Where(x => x.UserId == userId);
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(cancellationToken);
    }

    public void Add(UserPreference preference) => db.UserPreferences.Add(preference);
}

public sealed class DocumentSequenceRepository(FFSDbContext db)
    : IDocumentSequenceRepository
{
    public Task<DocumentSequence?> FindByNameAsync(
        string name,
        CancellationToken cancellationToken = default) =>
        db.DocumentSequences.FirstOrDefaultAsync(x => x.Name == name, cancellationToken);

    public void Add(DocumentSequence sequence) => db.DocumentSequences.Add(sequence);
}
