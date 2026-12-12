using FFS.Implementation.Interfaces.Platform;
using FFS.Infrastructure.Models.Core;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Platform;

public sealed class NotificationFeedQuery(FFSDbContext db) : INotificationFeedQuery
{
    public async Task<IReadOnlyList<LicenceSignal>> LicencesAsync(
        Guid? branchId,
        DateOnly horizon,
        CancellationToken cancellationToken = default)
    {
        var staff = await db.Users.AsNoTracking()
            .Where(x => !x.IsArchived && x.Status == StaffStatuses.Active &&
                x.LicenseExpiresAt <= horizon && (branchId == null || x.BranchId == branchId))
            .Select(x => new LicenceSignal(
                LicenceSubjects.Staff, x.Id, x.Name, x.LicenseNumber, x.LicenseExpiresAt!.Value, x.BranchId))
            .ToListAsync(cancellationToken);
        var branches = await db.Branches.AsNoTracking()
            .Where(x => !x.IsArchived && x.LicenceExpiry <= horizon && (branchId == null || x.Id == branchId))
            .Select(x => new LicenceSignal(
                LicenceSubjects.Branch, x.Id, x.Name, x.LicenceNo, x.LicenceExpiry!.Value, x.Id))
            .ToListAsync(cancellationToken);
        var pharmacy = await db.Settings.AsNoTracking()
            .Where(x => x.LicenseExpiresAt <= horizon)
            .Select(x => new LicenceSignal(
                LicenceSubjects.Pharmacy, x.Id, x.LegalName, x.LicenseNumber, x.LicenseExpiresAt!.Value, null))
            .ToListAsync(cancellationToken);

        return [.. staff, .. branches, .. pharmacy];
    }

    public async Task<IReadOnlyList<TransferSignal>> OpenTransfersAsync(
        Guid? branchId, CancellationToken cancellationToken = default)
    {
        var transfers = db.StockTransfers.AsNoTracking().Where(x =>
            x.Status == TransferStatuses.Requested ||
            x.Status == TransferStatuses.Approved ||
            x.Status == TransferStatuses.InTransit);
        if (branchId is { } scope)
        {
            transfers = transfers.Where(x => x.FromBranchId == scope || x.ToBranchId == scope);
        }

        return await (from transfer in transfers
                      join origin in db.Branches on transfer.FromBranchId equals origin.Id
                      join destination in db.Branches on transfer.ToBranchId equals destination.Id
                      select new TransferSignal(transfer.Id, transfer.Number, transfer.Status, origin.Name, destination.Name))
            .ToListAsync(cancellationToken);
    }

    public async Task<SalesDigestSignal> SalesDigestAsync(
        Guid? branchId, DateOnly start, DateOnly end, CancellationToken cancellationToken = default)
    {
        var invoices = db.Invoices.AsNoTracking().Where(x =>
            x.VoidedAt == null && x.IssuedAt >= start && x.IssuedAt < end);
        if (branchId is { } scope)
        {
            invoices = invoices.Where(x => x.BranchId == scope);
        }

        var totals = await (from line in db.InvoiceLines
                            join invoice in invoices on line.InvoiceId equals invoice.Id
                            select line)
            .GroupBy(_ => 1)
            .Select(lines => new
            {
                Units = lines.Sum(x => (long)x.Quantity),
                GrossMargin = lines.Sum(x => x.LineTotal - x.Quantity * x.Medicine.CostPrice)
            })
            .FirstOrDefaultAsync(cancellationToken);
        var dispenses = await invoices.CountAsync(x => x.DispenseId != null, cancellationToken);
        return new SalesDigestSignal(totals?.Units ?? 0L, totals?.GrossMargin ?? 0m, dispenses);
    }

    public async Task<IReadOnlyList<LowStockSignal>> LowStockAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var onHandQuery = db.Batches.AsNoTracking().AsQueryable();
        if (branchId is { } scope)
        {
            onHandQuery = onHandQuery.Where(x => x.BranchId == scope);
        }

        var onHand = await onHandQuery
            .GroupBy(x => x.MedicineId)
            .Select(group => new { MedicineId = group.Key, Units = group.Sum(x => x.QuantityOnHand) })
            .ToDictionaryAsync(x => x.MedicineId, x => x.Units, cancellationToken);

        var medicines = await db.Medicines
            .AsNoTracking()
            .Where(x => !x.IsArchived)
            .Select(x => new
            {
                x.Id,
                x.Generic,
                x.Brand,
                x.Strength,
                x.ReorderMin,
                x.ReorderMax,
                x.PreferredSupplierId
            })
            .ToListAsync(cancellationToken);

        var supplierIds = medicines
            .Where(x => x.PreferredSupplierId is not null)
            .Select(x => x.PreferredSupplierId!.Value)
            .Distinct()
            .ToList();

        Dictionary<Guid, string> suppliers = supplierIds.Count == 0
            ? new()
            : await db.Suppliers
                .AsNoTracking()
                .Where(x => supplierIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);

        return medicines
            .Select(medicine => new
            {
                Medicine = medicine,
                Units = onHand.GetValueOrDefault(medicine.Id)
            })
            .Where(item => item.Units <= item.Medicine.ReorderMin)
            .Select(item => new LowStockSignal(
                item.Medicine.Id,
                item.Medicine.Generic,
                item.Medicine.Brand,
                item.Medicine.Strength,
                item.Units,
                item.Medicine.ReorderMin,
                item.Medicine.ReorderMax,
                item.Medicine.PreferredSupplierId,
                item.Medicine.PreferredSupplierId is { } supplierId
                    ? suppliers.GetValueOrDefault(supplierId)
                    : null))
            .ToList();
    }

    public async Task<IReadOnlyList<ExpirySignal>> ExpiringAsync(
        Guid? branchId,
        DateOnly horizon,
        CancellationToken cancellationToken = default)
    {
        var query = db.Batches
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Where(x =>
                x.QuantityOnHand > 0 &&
                x.Expiry <= horizon &&
                !x.Medicine.IsArchived);

        if (branchId is { } scope)
        {
            query = query.Where(x => x.BranchId == scope);
        }

        return await query
            .Select(x => new ExpirySignal(
                x.Id,
                x.BatchNo,
                x.Medicine.Brand,
                x.Medicine.Strength,
                x.Medicine.Category,
                x.Location,
                x.QuantityOnHand,
                x.Expiry,
                x.Quarantined))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<ClaimSignal>> OpenClaimsAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Claims
            .AsNoTracking()
            .Include(x => x.Invoice)
            .Include(x => x.Payer)
            .Where(x =>
                x.Status == ClaimStatuses.Draft ||
                x.Status == ClaimStatuses.Submitted ||
                x.Status == ClaimStatuses.InReview);

        if (branchId is { } scope)
        {
            query = query.Where(x => x.Invoice.BranchId == scope);
        }

        return await query
            .Select(x => new ClaimSignal(
                x.Id,
                x.Number,
                x.Payer.Name,
                x.Invoice.CustomerName,
                x.Status,
                x.Approved > 0m ? x.Approved : x.Claimed))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<RequisitionSignal>> PendingRequisitionsAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Requisitions
            .AsNoTracking()
            .Include(x => x.Lines)
            .Where(x => x.Status == RequisitionStatuses.Pending);

        if (branchId is { } scope)
        {
            query = query.Where(x => x.BranchId == scope);
        }

        var requisitions = await query
            .Select(x => new
            {
                x.Id,
                x.Number,
                x.BranchId,
                x.RequestedByUserId,
                x.Urgency,
                LineCount = x.Lines.Count,
                x.CreatedAt
            })
            .ToListAsync(cancellationToken);

        var branchIds = requisitions.Select(x => x.BranchId).Distinct().ToList();
        Dictionary<Guid, string> branches = branchIds.Count == 0
            ? new()
            : await db.Branches
                .AsNoTracking()
                .Where(x => branchIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);

        var requesterIds = requisitions.Select(x => x.RequestedByUserId).Distinct().ToList();
        Dictionary<Guid, string> requesters = requesterIds.Count == 0
            ? new()
            : await db.Users
                .AsNoTracking()
                .Where(x => requesterIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);

        return requisitions
            .Select(x => new RequisitionSignal(
                x.Id,
                x.Number,
                x.BranchId,
                branches.GetValueOrDefault(x.BranchId, string.Empty),
                requesters.GetValueOrDefault(x.RequestedByUserId, string.Empty),
                x.Urgency,
                x.LineCount,
                x.CreatedAt))
            .ToList();
    }
}

public sealed class NotificationReadRepository(FFSDbContext db) : INotificationReadRepository
{
    public async Task<IReadOnlyCollection<string>> KeysAsync(
        Guid userId,
        CancellationToken cancellationToken = default) =>
        await db.NotificationReads
            .AsNoTracking()
            .Where(x => x.UserId == userId)
            .Select(x => x.NotificationKey)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyCollection<string>> ExistingKeysAsync(
        Guid userId,
        IReadOnlyCollection<string> keys,
        CancellationToken cancellationToken = default) =>
        await db.NotificationReads
            .Where(x => x.UserId == userId && keys.Contains(x.NotificationKey))
            .Select(x => x.NotificationKey)
            .ToListAsync(cancellationToken);

    public async Task<NotificationRead?> FindAsync(
        Guid userId,
        string notificationKey,
        CancellationToken cancellationToken = default) =>
        await db.NotificationReads.FirstOrDefaultAsync(
            x => x.UserId == userId && x.NotificationKey == notificationKey,
            cancellationToken);

    public void AddRange(IEnumerable<NotificationRead> reads) => db.NotificationReads.AddRange(reads);

    public void Remove(NotificationRead read) => db.NotificationReads.Remove(read);
}
