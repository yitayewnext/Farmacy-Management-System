using FFS.Implementation.Interfaces.Platform;
using FFS.Infrastructure.Models.Dispensing;
using FFS.Infrastructure.Models.Inventory;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Platform;

public sealed class ReportQuery(FFSDbContext db) : IReportQuery
{
    public async Task<IReadOnlyList<MedicineSaleRow>> MedicineSalesAsync(
        Guid medicineId,
        DateOnly? from,
        DateOnly? to,
        Guid? branchId,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.InvoiceLines
            .AsNoTracking()
            .Where(x => x.MedicineId == medicineId && x.Invoice.VoidedAt == null);

        if (branchId is { } branch)
        {
            query = query.Where(x => x.Invoice.BranchId == branch);
        }

        if (from is { } start)
        {
            query = query.Where(x => x.Invoice.IssuedAt >= start);
        }

        if (to is { } end)
        {
            query = query.Where(x => x.Invoice.IssuedAt <= end);
        }

        return await query
            .OrderByDescending(x => x.Invoice.IssuedAt)
            .ThenByDescending(x => x.Invoice.Number)
            .Take(take)
            .Select(x => new MedicineSaleRow(x.Invoice.IssuedAt, x.Invoice.Number, x.Quantity, x.UnitPrice, x.LineTotal))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<SalesLineRow>> SalesLinesAsync(
        DateOnly? from,
        DateOnly? to,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.InvoiceLines
            .AsNoTracking()
            .Where(x => x.Invoice.VoidedAt == null);

        if (branchId is { } branch)
        {
            query = query.Where(x => x.Invoice.BranchId == branch);
        }

        if (from is { } start)
        {
            query = query.Where(x => x.Invoice.IssuedAt >= start);
        }

        if (to is { } end)
        {
            query = query.Where(x => x.Invoice.IssuedAt <= end);
        }

        return await query
            .Select(x => new SalesLineRow(
                x.MedicineId,
                x.Quantity,
                x.LineTotal,
                x.Medicine.CostPrice,
                x.Medicine.Category,
                x.Medicine.Schedule,
                x.Invoice.IssuedAt,
                x.Invoice.Number))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Medicine>> ActiveMedicinesAsync(
        CancellationToken cancellationToken = default) =>
        await db.Medicines
            .AsNoTracking()
            .Where(x => !x.IsArchived)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<Medicine>> MedicinesByCategoryAsync(
        string? category,
        CancellationToken cancellationToken = default) =>
        await db.Medicines
            .AsNoTracking()
            .Where(x => category == null || x.Category == category)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyDictionary<Guid, int>> OnHandAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches.AsNoTracking().AsQueryable();
        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        return await query
            .GroupBy(x => x.MedicineId)
            .Select(group => new { MedicineId = group.Key, Units = group.Sum(x => x.QuantityOnHand) })
            .ToDictionaryAsync(x => x.MedicineId, x => x.Units, cancellationToken);
    }

    public async Task<IReadOnlyList<StockAdjustment>> ExpiredAdjustmentsAsync(
        Guid? branchId,
        DateTimeOffset? from,
        DateTimeOffset? toExclusive,
        CancellationToken cancellationToken = default)
    {
        var query = db.StockAdjustments
            .AsNoTracking()
            .Include(x => x.Batch)
            .Include(x => x.Medicine)
            .Where(x => x.Reason == AdjustmentReasons.Expired);

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        if (from is { } start)
        {
            query = query.Where(x => x.LoggedAt >= start);
        }

        if (toExclusive is { } end)
        {
            query = query.Where(x => x.LoggedAt < end);
        }

        return await query.ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Batch>> ExpiryBatchesAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Where(x => x.QuantityOnHand > 0);

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        return await query.ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyDictionary<Guid, string>> BranchNamesAsync(
        CancellationToken cancellationToken = default) =>
        await db.Branches
            .AsNoTracking()
            .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);

    public async Task<IReadOnlyList<ControlledEntry>> ControlledEntriesAsync(
        Guid? branchId,
        DateTimeOffset? from,
        DateTimeOffset? toExclusive,
        CancellationToken cancellationToken = default)
    {
        var query = db.ControlledRegister
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Include(x => x.Patient)
            .Include(x => x.Doctor)
            .AsQueryable();

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        if (from is { } start)
        {
            query = query.Where(x => x.LoggedAt >= start);
        }

        if (toExclusive is { } end)
        {
            query = query.Where(x => x.LoggedAt < end);
        }

        return await query
            .OrderByDescending(x => x.LoggedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Batch>> FindBatchesAsync(
        string needle,
        Guid? branchId,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Where(x =>
                x.BatchNo.ToLower().Contains(needle) ||
                x.Medicine.Generic.ToLower().Contains(needle) ||
                x.Medicine.Brand.ToLower().Contains(needle));

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        return await query
            .OrderBy(x => x.BatchNo)
            .Take(take)
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyDictionary<string, int>> SoldUnitsByBatchAsync(
        IReadOnlyCollection<string> batchNumbers,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        if (batchNumbers.Count == 0)
        {
            return new Dictionary<string, int>();
        }

        var query = db.DispenseLines
            .AsNoTracking()
            .Where(x => batchNumbers.Contains(x.BatchNo));

        if (branchId is { } branch)
        {
            query = query.Where(x => x.Dispense.BranchId == branch);
        }

        return await query
            .GroupBy(x => x.BatchNo)
            .Select(group => new { BatchNo = group.Key, Units = group.Sum(x => x.Quantity) })
            .ToDictionaryAsync(x => x.BatchNo, x => x.Units, cancellationToken);
    }

    public async Task<IReadOnlyList<string>> SoldBatchNumbersAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.DispenseLines.AsNoTracking().AsQueryable();
        if (branchId is { } branch)
        {
            query = query.Where(x => x.Dispense.BranchId == branch);
        }

        return await query
            .Select(x => x.BatchNo)
            .Distinct()
            .OrderBy(x => x)
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Batch>> BatchesByNumberAsync(
        string batchNo,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Include(x => x.Branch)
            .Where(x => x.BatchNo == batchNo);

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        return await query.ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<DispenseLine>> DispenseLinesByBatchAsync(
        string batchNo,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.DispenseLines
            .AsNoTracking()
            .Include(x => x.Dispense)
            .ThenInclude(x => x.Patient)
            .Where(x => x.BatchNo == batchNo);

        if (branchId is { } branch)
        {
            query = query.Where(x => x.Dispense.BranchId == branch);
        }

        return await query.ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<DispenseReturn>> ReturnsByBatchAsync(
        string batchNo,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.DispenseReturns
            .AsNoTracking()
            .Include(x => x.Patient)
            .Where(x => x.BatchNo == batchNo);

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        return await query.ToListAsync(cancellationToken);
    }
}
