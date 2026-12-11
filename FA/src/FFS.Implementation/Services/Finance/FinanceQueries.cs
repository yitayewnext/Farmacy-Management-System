using FFS.Implementation.Interfaces.Finance;
using FFS.Infrastructure.Models.Procurement;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Finance;

public sealed class FinanceQuery(FFSDbContext db) : IFinanceQuery
{
    public async Task<IReadOnlyList<GoodsReceipt>> ReceiptsAsync(
        IReadOnlyCollection<Guid> supplierIds,
        CancellationToken cancellationToken = default)
    {
        if (supplierIds.Count == 0)
        {
            return [];
        }

        return await db.GoodsReceipts
            .AsNoTracking()
            .Include(x => x.Lines)
            .Where(x => supplierIds.Contains(x.SupplierId))
            .OrderBy(x => x.ReceivedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<SupplierCreditRow>> CreditsAsync(
        IReadOnlyCollection<Guid> supplierIds,
        CancellationToken cancellationToken = default)
    {
        if (supplierIds.Count == 0)
        {
            return [];
        }

        var rows = await db.PurchaseReturns
            .AsNoTracking()
            .Where(x =>
                supplierIds.Contains(x.SupplierId) &&
                x.Status == PurchaseReturnStatuses.Credited)
            .Select(x => new { x.SupplierId, x.Quantity, x.UnitValue })
            .ToListAsync(cancellationToken);

        return rows
            .Select(x => new SupplierCreditRow(x.SupplierId, x.Quantity, x.UnitValue))
            .ToList();
    }

    public async Task<IReadOnlyList<SupplierPaymentRow>> SupplierPaymentsAsync(
        IReadOnlyCollection<Guid> supplierIds,
        CancellationToken cancellationToken = default)
    {
        if (supplierIds.Count == 0)
        {
            return [];
        }

        var rows = await db.SupplierPayments
            .AsNoTracking()
            .Where(x => supplierIds.Contains(x.SupplierId))
            .Select(x => new { x.SupplierId, x.Amount })
            .ToListAsync(cancellationToken);

        return rows
            .Select(x => new SupplierPaymentRow(x.SupplierId, x.Amount))
            .ToList();
    }

    public async Task<DayCloseInputs> DayCloseInputsAsync(
        DateOnly businessDate,
        Guid branchId,
        bool includeSupplierPayments,
        CancellationToken cancellationToken = default)
    {
        var start = new DateTimeOffset(
            businessDate.ToDateTime(TimeOnly.MinValue),
            TimeSpan.Zero);
        var end = start.AddDays(1);

        var invoices = await db.Invoices
            .AsNoTracking()
            .Where(x => x.BranchId == branchId && x.VoidedAt == null && x.IssuedAt == businessDate)
            .Select(x => x.Subtotal)
            .ToListAsync(cancellationToken);

        var payments = await db.Payments
            .AsNoTracking()
            .Where(x => x.BranchId == branchId && x.ReceivedAt >= start && x.ReceivedAt < end)
            .Select(x => new { x.Amount, x.Method })
            .ToListAsync(cancellationToken);

        var claims = await db.Claims
            .AsNoTracking()
            .Where(x =>
                x.Invoice.BranchId == branchId &&
                (x.SubmittedAt ?? x.CreatedAt) >= start &&
                (x.SubmittedAt ?? x.CreatedAt) < end)
            .Select(x => new { x.Claimed, x.Approved, x.Status })
            .ToListAsync(cancellationToken);

        var returns = await db.DispenseReturns
            .AsNoTracking()
            .Where(x => x.BranchId == branchId && x.LoggedAt >= start && x.LoggedAt < end)
            .Select(x => new { x.Refund, x.RefundMethod })
            .ToListAsync(cancellationToken);

        var expenses = await db.Expenses
            .AsNoTracking()
            .Where(x => x.BranchId == branchId && x.Date == businessDate)
            .Select(x => new { x.Amount, x.Method })
            .ToListAsync(cancellationToken);

        // Supplier payments are organisation-wide (they carry no branch); they land in the warehouse's close.
        var supplierPayments = includeSupplierPayments
            ? await db.SupplierPayments
                .AsNoTracking()
                .Where(x => x.PaidAt == businessDate)
                .Select(x => x.Amount)
                .ToListAsync(cancellationToken)
            : [];

        var shifts = await db.Shifts
            .AsNoTracking()
            .Where(x =>
                x.BranchId == branchId &&
                ((x.OpenedAt >= start && x.OpenedAt < end) ||
                 (x.ClosedAt != null && x.ClosedAt >= start && x.ClosedAt < end)))
            .Select(x => new
            {
                x.OpeningFloat,
                x.CashSales,
                x.CardSales,
                x.MobileSales,
                x.Payouts,
                x.CountedCash,
                x.ClosedAt
            })
            .ToListAsync(cancellationToken);

        return new DayCloseInputs(
            invoices,
            payments
                .Select(x => new PaymentSnapshotRow(x.Amount, x.Method))
                .ToList(),
            claims
                .Select(x => new ClaimSnapshotRow(x.Claimed, x.Approved, x.Status))
                .ToList(),
            returns
                .Select(x => new RefundSnapshotRow(x.Refund, x.RefundMethod))
                .ToList(),
            expenses
                .Select(x => new ExpenseSnapshotRow(x.Amount, x.Method))
                .ToList(),
            supplierPayments,
            shifts
                .Select(x => new ShiftSnapshotRow(
                    x.OpeningFloat,
                    x.CashSales,
                    x.CardSales,
                    x.MobileSales,
                    x.Payouts,
                    x.CountedCash,
                    x.ClosedAt))
                .ToList());
    }
}
