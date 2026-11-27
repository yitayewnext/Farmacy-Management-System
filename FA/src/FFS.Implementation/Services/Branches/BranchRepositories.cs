using FFS.Implementation.Interfaces.Branches;
using FFS.Infrastructure.Models.Branches;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Branches;

public sealed class StockTransferRepository(FFSDbContext db) : IStockTransferRepository
{
    public async Task<(IReadOnlyList<StockTransfer> Items, int Total)> ListAsync(
        string? status,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.StockTransfers
            .AsNoTracking()
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .Include(x => x.Lines)
            .ThenInclude(x => x.Allocations)
            .ThenInclude(x => x.Batch)
            .AsSplitQuery();

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(x => x.Status == status);
        }

        if (branchId is { } branch)
        {
            query = query.Where(x => x.FromBranchId == branch || x.ToBranchId == branch);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public async Task<StockTransfer?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.StockTransfers
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .Include(x => x.Lines)
            .ThenInclude(x => x.Allocations)
            .ThenInclude(x => x.Batch)
            .AsSplitQuery();

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(StockTransfer transfer) => db.StockTransfers.Add(transfer);

    public void AddAllocation(StockTransferAllocation allocation) =>
        db.StockTransferAllocations.Add(allocation);
}

public sealed class RequisitionRepository(FFSDbContext db) : IRequisitionRepository
{
    public async Task<(IReadOnlyList<Requisition> Items, int Total)> ListAsync(
        string? status,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Requisitions
            .AsNoTracking()
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(x => x.Status == status);
        }

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public async Task<Requisition?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Requisitions
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .AsQueryable();

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(Requisition requisition) => db.Requisitions.Add(requisition);
}
