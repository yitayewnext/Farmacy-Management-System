using FFS.Implementation.Interfaces.Finance;
using FFS.Infrastructure.Models.Finance;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Finance;

public sealed class ExpenseRepository(FFSDbContext db) : IExpenseRepository
{
    public async Task<(IReadOnlyList<Expense> Items, int Total)> ListPagedAsync(
        Guid? branchId,
        DateOnly? from,
        DateOnly? to,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Expenses.AsNoTracking().AsQueryable();

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        if (from is { } start)
        {
            query = query.Where(x => x.Date >= start);
        }

        if (to is { } end)
        {
            query = query.Where(x => x.Date <= end);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.Date)
            .ThenByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public void Add(Expense expense) => db.Expenses.Add(expense);
}

public sealed class SupplierPaymentRepository(FFSDbContext db) : ISupplierPaymentRepository
{
    public async Task<(IReadOnlyList<SupplierPayment> Items, int Total)> ListPagedAsync(
        Guid? supplierId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.SupplierPayments
            .AsNoTracking()
            .Include(x => x.Supplier)
            .AsQueryable();

        if (supplierId is { } supplier)
        {
            query = query.Where(x => x.SupplierId == supplier);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.PaidAt)
            .ThenByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public void Add(SupplierPayment payment) => db.SupplierPayments.Add(payment);
}

public sealed class DayCloseRepository(FFSDbContext db) : IDayCloseRepository
{
    public async Task<(IReadOnlyList<DayClose> Items, int Total)> ListPagedAsync(
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.DayCloses.AsNoTracking().AsQueryable();
        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.BusinessDate)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<DayClose?> FindByDateAsync(
        Guid branchId,
        DateOnly businessDate,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.DayCloses.Where(x => x.BranchId == branchId && x.BusinessDate == businessDate);
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return query.FirstOrDefaultAsync(cancellationToken);
    }

    public Task<DayClose?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.DayCloses.Where(x => x.Id == id);
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return query.FirstOrDefaultAsync(cancellationToken);
    }

    public void Add(DayClose close) => db.DayCloses.Add(close);
}
