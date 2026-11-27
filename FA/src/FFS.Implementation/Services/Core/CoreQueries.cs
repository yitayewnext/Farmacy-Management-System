using FFS.Implementation.Interfaces.Core;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Core;

public sealed class BranchStatisticsQuery(FFSDbContext db) : IBranchStatisticsQuery
{
    public async Task<IReadOnlyDictionary<Guid, BranchStatistics>> GetAsync(
        IReadOnlyCollection<Guid> branchIds,
        CancellationToken cancellationToken = default)
    {
        if (branchIds.Count == 0)
        {
            return new Dictionary<Guid, BranchStatistics>();
        }

        var staff = await db.Users
            .AsNoTracking()
            .Where(x =>
                x.BranchId != null &&
                branchIds.Contains(x.BranchId.Value) &&
                !x.IsArchived &&
                x.Status == StaffStatuses.Active)
            .GroupBy(x => x.BranchId!.Value)
            .Select(group => new { BranchId = group.Key, Count = group.Count() })
            .ToListAsync(cancellationToken);

        var stock = await db.Batches
            .AsNoTracking()
            .Where(x => branchIds.Contains(x.BranchId))
            .GroupBy(x => x.BranchId)
            .Select(group => new
            {
                BranchId = group.Key,
                Units = group.Sum(x => x.QuantityOnHand),
                Value = group.Sum(x => x.QuantityOnHand * x.UnitCost)
            })
            .ToListAsync(cancellationToken);

        var result = branchIds.ToDictionary(id => id, _ => new BranchStatistics(0, 0, 0m));
        foreach (var item in staff)
        {
            result[item.BranchId] = result[item.BranchId] with { StaffCount = item.Count };
        }

        foreach (var item in stock)
        {
            result[item.BranchId] = result[item.BranchId] with
            {
                StockUnits = item.Units,
                StockValue = item.Value
            };
        }

        return result;
    }
}

public sealed class ShiftTotalsQuery(FFSDbContext db) : IShiftTotalsQuery
{
    public async Task<ShiftTotalsSnapshot> GetAsync(
        Guid branchId,
        DateTimeOffset from,
        DateTimeOffset to,
        DateOnly cashExpenseDate,
        CancellationToken cancellationToken = default)
    {
        var payments = await db.Payments
            .AsNoTracking()
            .Where(x => x.BranchId == branchId && x.ReceivedAt >= from && x.ReceivedAt < to)
            .Select(x => new { x.Method, x.Amount })
            .ToListAsync(cancellationToken);

        var refunds = await db.DispenseReturns
            .AsNoTracking()
            .Where(x =>
                x.BranchId == branchId &&
                x.LoggedAt >= from &&
                x.LoggedAt < to &&
                x.RefundMethod == RefundMethods.Cash)
            .SumAsync(x => x.Refund, cancellationToken);

        var payouts = await db.Expenses
            .AsNoTracking()
            .Where(x =>
                x.BranchId == branchId &&
                x.Date == cashExpenseDate &&
                x.Method == ExpenseMethods.Cash)
            .SumAsync(x => x.Amount, cancellationToken);

        return new ShiftTotalsSnapshot(
            payments.Where(x => x.Method == PaymentMethods.Cash).Sum(x => x.Amount) - refunds,
            payments.Where(x => x.Method == PaymentMethods.Card).Sum(x => x.Amount),
            payments.Where(x => x.Method == PaymentMethods.MobileMoney).Sum(x => x.Amount),
            payouts);
    }
}
