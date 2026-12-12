using FFS.Implementation.Interfaces.Inventory;
using FFS.Infrastructure.Models.Inventory;
using FFS.Shared.Domain;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Inventory;

public sealed class MedicineRepository(FFSDbContext db) : IMedicineRepository
{
    public async Task<IReadOnlyList<Medicine>> ListAsync(
        string? search,
        string? category,
        string? schedule,
        bool includeArchived,
        CancellationToken cancellationToken = default)
    {
        var query = db.Medicines.AsNoTracking().AsQueryable();
        if (!includeArchived)
        {
            query = query.Where(x => !x.IsArchived);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.Generic.Contains(term) ||
                x.Brand.Contains(term) ||
                x.Sku.Contains(term) ||
                x.Barcode.Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(category))
        {
            query = query.Where(x => x.Category == category);
        }

        if (!string.IsNullOrWhiteSpace(schedule))
        {
            query = query.Where(x => x.Schedule == schedule);
        }

        return await query
            .OrderBy(x => x.Generic)
            .ThenBy(x => x.Brand)
            .ToListAsync(cancellationToken);
    }

    public async Task<Medicine?> FindAsync(
        Guid id,
        bool includeArchived = false,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Medicines.AsQueryable();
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

    public Task<Medicine?> FindBySkuAsync(string sku, CancellationToken cancellationToken = default)
    {
        var lowered = sku.ToLowerInvariant();
        return db.Medicines.AsNoTracking()
            .Where(x => !x.IsArchived && x.Sku.ToLower() == lowered)
            .OrderBy(x => x.Id)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<Medicine?> FindByCodeAsync(string code, CancellationToken cancellationToken = default)
    {
        var spellings = ProductCode.Spellings(code);
        return await db.Medicines.AsNoTracking()
            .Where(x => !x.IsArchived && x.Barcode != "" && spellings.Contains(x.Barcode))
            .OrderByDescending(x => x.Barcode == spellings[0])
            .ThenBy(x => x.Id)
            .FirstOrDefaultAsync(cancellationToken) ?? await FindBySkuAsync(code.Trim(), cancellationToken);
    }

    public Task<bool> SkuExistsAsync(
        string sku,
        Guid? excludeMedicineId = null,
        CancellationToken cancellationToken = default) =>
        db.Medicines.AnyAsync(
            x => x.Sku == sku && (excludeMedicineId == null || x.Id != excludeMedicineId),
            cancellationToken);

    public Task<bool> BarcodeExistsAsync(
        string barcode,
        Guid? excludeMedicineId = null,
        CancellationToken cancellationToken = default) =>
        db.Medicines.AnyAsync(
            x => x.Barcode == barcode && (excludeMedicineId == null || x.Id != excludeMedicineId),
            cancellationToken);

    public async Task<IReadOnlyList<Medicine>> ListByIdsAsync(
        IReadOnlyCollection<Guid> ids,
        bool includeArchived = false,
        CancellationToken cancellationToken = default)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var query = db.Medicines
            .AsNoTracking()
            .Where(x => ids.Contains(x.Id));

        if (!includeArchived)
        {
            query = query.Where(x => !x.IsArchived);
        }

        return await query.ToListAsync(cancellationToken);
    }

    public void Add(Medicine medicine) => db.Medicines.Add(medicine);
}

public sealed class BatchRepository(FFSDbContext db) : IBatchRepository
{
    public async Task<IReadOnlyList<Batch>> ListForMedicineAsync(
        Guid medicineId,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches
            .AsNoTracking()
            .Include(x => x.Branch)
            .Include(x => x.Medicine)
            .Where(x => x.MedicineId == medicineId);

        if (branchId is { } filter)
        {
            query = query.Where(x => x.BranchId == filter);
        }

        return await query
            .OrderBy(x => x.Expiry)
            .ThenBy(x => x.BatchNo)
            .ToListAsync(cancellationToken);
    }

    public async Task<(IReadOnlyList<Batch> Items, int Total)> ListPagedAsync(
        Guid? medicineId,
        Guid? branchId,
        bool expiringOnly,
        DateOnly horizon,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Include(x => x.Branch)
            .AsQueryable();

        if (medicineId is { } medicine)
        {
            query = query.Where(x => x.MedicineId == medicine);
        }

        if (branchId is { } filter)
        {
            query = query.Where(x => x.BranchId == filter);
        }

        if (expiringOnly)
        {
            query = query.Where(x => x.QuantityOnHand > 0 && x.Expiry <= horizon);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderBy(x => x.Expiry)
            .ThenBy(x => x.BatchNo)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public async Task<Batch?> FindAsync(
        Guid id,
        Guid medicineId,
        Guid branchId,
        bool tracking = true,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches.AsQueryable();
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(
            x => x.Id == id && x.MedicineId == medicineId && x.BranchId == branchId,
            cancellationToken);
    }

    public async Task<Batch?> FindByIdAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches.AsQueryable();
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public async Task<Batch?> FindByNumberAsync(
        Guid branchId,
        Guid medicineId,
        string batchNo,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches.AsQueryable();
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(
            x => x.BranchId == branchId &&
                 x.MedicineId == medicineId &&
                 x.BatchNo == batchNo,
            cancellationToken);
    }

    public async Task<IReadOnlyList<Batch>> ListByIdsAsync(
        IReadOnlyCollection<Guid> ids,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var query = db.Batches.Where(x => ids.Contains(x.Id));
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.ToListAsync(cancellationToken);
    }

    public Task<bool> ExistsAsync(
        Guid branchId,
        Guid medicineId,
        string batchNo,
        Guid? excludeBatchId = null,
        CancellationToken cancellationToken = default)
    {        var normalized = batchNo.Trim();
        return db.Batches.AnyAsync(
            x => x.BranchId == branchId &&
                 x.MedicineId == medicineId &&
                 x.BatchNo == normalized &&
                 (excludeBatchId == null || x.Id != excludeBatchId),
            cancellationToken);
    }

    public async Task<int> SumAvailableOnHandAsync(
        Guid medicineId,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches
            .AsNoTracking()
            .Where(x => x.MedicineId == medicineId && x.QuantityOnHand > 0 && !x.Quarantined);

        if (branchId is { } filter)
        {
            query = query.Where(x => x.BranchId == filter);
        }

        return await query.SumAsync(x => x.QuantityOnHand, cancellationToken);
    }

    public async Task<IReadOnlyDictionary<Guid, MedicineStockSnapshot>> SnapshotsAsync(
        IReadOnlyCollection<Guid> medicineIds,
        Guid? branchId,
        DateOnly today,
        CancellationToken cancellationToken = default)
    {
        if (medicineIds.Count == 0)
        {
            return new Dictionary<Guid, MedicineStockSnapshot>();
        }

        var query = db.Batches
            .AsNoTracking()
            .Where(x => medicineIds.Contains(x.MedicineId));

        if (branchId is { } filter)
        {
            query = query.Where(x => x.BranchId == filter);
        }

        var rows = await query
            .Select(x => new
            {
                x.MedicineId,
                x.QuantityOnHand,
                x.Expiry,
                x.Quarantined
            })
            .ToListAsync(cancellationToken);

        return rows
            .GroupBy(x => x.MedicineId)
            .ToDictionary(
                group => group.Key,
                group => new MedicineStockSnapshot(
                    group.Where(x => !x.Quarantined).Sum(x => x.QuantityOnHand),
                    group.Where(x => !x.Quarantined && x.Expiry >= today).Sum(x => x.QuantityOnHand),
                    group.Count(x => x.QuantityOnHand > 0),
                    group
                        .Where(x => !x.Quarantined && x.QuantityOnHand > 0)
                        .Select(x => (DateOnly?)x.Expiry)
                        .Min()));
    }

    public async Task<IReadOnlyList<BatchStockRow>> StockRowsAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches.AsNoTracking().AsQueryable();
        if (branchId is { } filter)
        {
            query = query.Where(x => x.BranchId == filter);
        }

        return await query
            .Select(x => new BatchStockRow(
                x.MedicineId,
                x.QuantityOnHand,
                x.UnitCost,
                x.Expiry,
                x.Quarantined))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Batch>> ListByNumberAsync(
        string batchNo,
        Guid? branchId,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {        var query = db.Batches.AsQueryable();
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        query = query.Where(x => x.BatchNo == batchNo);
        if (branchId is { } filter)
        {
            query = query.Where(x => x.BranchId == filter);
        }

        return await query.ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Batch>> ListAvailableAsync(
        Guid branchId,
        IReadOnlyCollection<Guid> medicineIds,
        DateOnly today,
        CancellationToken cancellationToken = default)
    {
        if (medicineIds.Count == 0)
        {
            return [];
        }

        return await db.Batches
            .Where(x =>
                x.BranchId == branchId &&
                medicineIds.Contains(x.MedicineId) &&
                !x.Quarantined &&
                x.QuantityOnHand > 0 &&
                x.Expiry > today)
            .OrderBy(x => x.Expiry)
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Batch>> ListForBranchAsync(
        Guid branchId,
        IReadOnlyCollection<Guid> medicineIds,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        if (medicineIds.Count == 0)
        {
            return [];
        }

        var query = db.Batches.Where(
            x => x.BranchId == branchId && medicineIds.Contains(x.MedicineId));

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.ToListAsync(cancellationToken);
    }

    public Task<int> SumAvailableAsync(
        Guid branchId,
        Guid medicineId,
        DateOnly today,
        CancellationToken cancellationToken = default) =>
        db.Batches
            .Where(x =>
                x.BranchId == branchId &&
                x.MedicineId == medicineId &&
                !x.Quarantined &&
                x.QuantityOnHand > 0 &&
                x.Expiry > today)
            .SumAsync(x => x.QuantityOnHand, cancellationToken);

    public async Task<IReadOnlyDictionary<Guid, int>> OnHandByMedicineAsync(
        Guid branchId,
        IReadOnlyCollection<Guid> medicineIds,
        CancellationToken cancellationToken = default)
    {
        if (medicineIds.Count == 0)
        {
            return new Dictionary<Guid, int>();
        }

        return await db.Batches
            .AsNoTracking()
            .Where(x =>
                x.BranchId == branchId &&
                medicineIds.Contains(x.MedicineId) &&
                !x.Quarantined)
            .GroupBy(x => x.MedicineId)
            .Select(group => new { MedicineId = group.Key, Quantity = group.Sum(x => x.QuantityOnHand) })
            .ToDictionaryAsync(x => x.MedicineId, x => x.Quantity, cancellationToken);
    }

    public void Add(Batch batch) => db.Batches.Add(batch);
}

public sealed class StockAdjustmentRepository(FFSDbContext db) : IStockAdjustmentRepository
{
    public async Task<(IReadOnlyList<StockAdjustment> Items, int Total)> ListPagedAsync(
        Guid? medicineId,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = FilteredQuery(branchId);
        if (medicineId is { } medicine)
        {
            query = query.Where(x => x.MedicineId == medicine);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.LoggedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public async Task<IReadOnlyList<StockAdjustment>> ListRecentAsync(
        Guid medicineId,
        Guid? branchId,
        int take,
        CancellationToken cancellationToken = default) =>
        await FilteredQuery(branchId)
            .Where(x => x.MedicineId == medicineId)
            .OrderByDescending(x => x.LoggedAt)
            .Take(take)
            .ToListAsync(cancellationToken);

    public void Add(StockAdjustment adjustment) => db.StockAdjustments.Add(adjustment);

    private IQueryable<StockAdjustment> FilteredQuery(Guid? branchId)
    {
        var query = db.StockAdjustments
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Include(x => x.Batch)
            .Include(x => x.Branch)
            .AsQueryable();

        return branchId is { } filter ? query.Where(x => x.BranchId == filter) : query;
    }
}
