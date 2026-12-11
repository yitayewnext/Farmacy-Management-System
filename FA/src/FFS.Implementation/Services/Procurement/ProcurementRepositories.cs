using FFS.Implementation.Interfaces.Procurement;
using FFS.Infrastructure.Models.Procurement;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Procurement;

public sealed class SupplierRepository(FFSDbContext db) : ISupplierRepository
{
    public async Task<IReadOnlyList<Supplier>> ListAsync(
        string? search,
        bool includeCatalog = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Suppliers
            .AsNoTracking()
            .Where(x => !x.IsArchived);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x => x.Name.Contains(term) || x.Code.Contains(term));
        }

        if (includeCatalog)
        {
            query = query
                .Include(x => x.Catalog)
                .ThenInclude(x => x.Medicine);
        }

        return await query
            .OrderBy(x => x.Name)
            .ToListAsync(cancellationToken);
    }

    public async Task<(IReadOnlyList<Supplier> Items, int Total)> SearchAsync(
        string? search,
        string? status,
        int skip,
        int take,
        bool includeCatalog = false,
        bool archived = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Suppliers
            .AsNoTracking()
            .Where(x => x.IsArchived == archived);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.Name.Contains(term) ||
                x.Code.Contains(term) ||
                x.ContactPerson.Contains(term) ||
                x.Phone.Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(x => x.Status == status);
        }

        if (includeCatalog)
        {
            query = query
                .Include(x => x.Catalog)
                .ThenInclude(x => x.Medicine);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderBy(x => x.Name)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public async Task<Supplier?> FindAsync(
        Guid id,
        bool includeCatalog = false,
        bool includeArchived = false,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Suppliers.AsQueryable();

        if (!includeArchived)
        {
            query = query.Where(x => !x.IsArchived);
        }

        if (includeCatalog)
        {
            query = query
                .Include(x => x.Catalog)
                .ThenInclude(x => x.Medicine);
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(Supplier supplier) => db.Suppliers.Add(supplier);

    public void AddCatalogEntry(SupplierCatalogEntry entry) => db.SupplierCatalog.Add(entry);

    public void RemoveCatalogEntry(SupplierCatalogEntry entry) => db.SupplierCatalog.Remove(entry);
}

public sealed class PurchaseOrderRepository(FFSDbContext db) : IPurchaseOrderRepository
{
    public Task<bool> AnyOpenForSupplierAsync(Guid supplierId, CancellationToken cancellationToken = default) =>
        db.PurchaseOrders.AnyAsync(x => x.SupplierId == supplierId &&
            (x.Status == PurchaseOrderStatuses.Draft || x.Status == PurchaseOrderStatuses.Sent ||
             x.Status == PurchaseOrderStatuses.Partial), cancellationToken);

    public async Task<(IReadOnlyList<PurchaseOrder> Items, int Total)> ListAsync(
        string? status,
        Guid? supplierId,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = DetailedQuery();

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(x => x.Status == status);
        }

        if (supplierId is { } supplier)
        {
            query = query.Where(x => x.SupplierId == supplier);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public async Task<PurchaseOrder?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = DetailedQuery();
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(PurchaseOrder order) => db.PurchaseOrders.Add(order);

    private IQueryable<PurchaseOrder> DetailedQuery() =>
        db.PurchaseOrders
            .Include(x => x.Supplier)
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .AsQueryable();
}

public sealed class GoodsReceiptRepository(FFSDbContext db) : IGoodsReceiptRepository
{
    public async Task<(IReadOnlyList<GoodsReceipt> Items, int Total)> ListAsync(
        Guid? supplierId,
        Guid? purchaseOrderId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = DetailedQuery();

        if (supplierId is { } supplier)
        {
            query = query.Where(x => x.SupplierId == supplier);
        }

        if (purchaseOrderId is { } order)
        {
            query = query.Where(x => x.PurchaseOrderId == order);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.ReceivedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<GoodsReceipt?> FindAsync(Guid id, CancellationToken cancellationToken = default) =>
        DetailedQuery()
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

    public void Add(GoodsReceipt receipt) => db.GoodsReceipts.Add(receipt);

    private IQueryable<GoodsReceipt> DetailedQuery() =>
        db.GoodsReceipts
            .AsNoTracking()
            .Include(x => x.Supplier)
            .Include(x => x.PurchaseOrder)
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .AsQueryable();
}

public sealed class PurchaseReturnRepository(FFSDbContext db) : IPurchaseReturnRepository
{
    public async Task<(IReadOnlyList<PurchaseReturn> Items, int Total)> ListAsync(
        Guid? supplierId,
        string? status,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.PurchaseReturns
            .AsNoTracking()
            .Include(x => x.Supplier)
            .Include(x => x.Medicine)
            .AsQueryable();

        if (supplierId is { } supplier)
        {
            query = query.Where(x => x.SupplierId == supplier);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(x => x.Status == status);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public async Task<PurchaseReturn?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.PurchaseReturns
            .Include(x => x.Supplier)
            .Include(x => x.Medicine)
            .AsQueryable();

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(PurchaseReturn purchaseReturn) => db.PurchaseReturns.Add(purchaseReturn);
}

public sealed class ProcurementQuery(FFSDbContext db) : IProcurementQuery
{
    public async Task<ProcurementKpiInputs> KpiInputsAsync(
        DateTimeOffset monthStart,
        CancellationToken cancellationToken = default)
    {
        var supplierStatuses = await db.Suppliers
            .AsNoTracking()
            .Where(x => !x.IsArchived)
            .Select(x => x.Status)
            .ToListAsync(cancellationToken);

        var openOrderCount = await db.PurchaseOrders
            .AsNoTracking()
            .CountAsync(x =>
                x.Status == PurchaseOrderStatuses.Draft ||
                x.Status == PurchaseOrderStatuses.Sent ||
                x.Status == PurchaseOrderStatuses.Partial,
                cancellationToken);

        var openOrderValue = await db.PurchaseOrderLines
            .AsNoTracking()
            .Where(x =>
                x.PurchaseOrder.Status == PurchaseOrderStatuses.Draft ||
                x.PurchaseOrder.Status == PurchaseOrderStatuses.Sent ||
                x.PurchaseOrder.Status == PurchaseOrderStatuses.Partial)
            .SumAsync(x => x.OrderedQty * x.UnitCost, cancellationToken);

        var receipts = await db.GoodsReceipts
            .AsNoTracking()
            .Where(x => x.ReceivedAt >= monthStart)
            .Select(x => new
            {
                x.Id,
                Value = x.Lines.Sum(line => line.Quantity * line.UnitCost)
            })
            .ToListAsync(cancellationToken);

        var pendingReturns = await db.PurchaseReturns
            .AsNoTracking()
            .Where(x => x.Status == PurchaseReturnStatuses.Pending)
            .Select(x => new { x.Quantity, x.UnitValue })
            .ToListAsync(cancellationToken);

        return new ProcurementKpiInputs(
            supplierStatuses,
            openOrderCount,
            openOrderValue,
            receipts
                .Select(x => new MonthlyReceiptRow(x.Id, x.Value))
                .ToList(),
            pendingReturns
                .Select(x => new PendingReturnRow(x.Quantity, x.UnitValue))
                .ToList());
    }
}
