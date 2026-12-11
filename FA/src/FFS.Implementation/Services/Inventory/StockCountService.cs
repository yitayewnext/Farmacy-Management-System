using FFS.Implementation.DTOs.Inventory;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Implementation.Services.Common;
using FFS.Infrastructure.DataContexts;
using FFS.Infrastructure.Models.Inventory;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;
using Microsoft.EntityFrameworkCore;

namespace FFS.Implementation.Services.Inventory;

public sealed class StockCountService(
    FFSDbContext db,
    ICurrentUserService user,
    IClock clock,
    IDocumentNumberGenerator numbers,
    IAuditWriter audit) : IStockCountService
{
    private const string Open = "Open";
    private const string Submitted = "Submitted";
    private const string Approved = "Approved";
    private const string Cancelled = "Cancelled";

    public async Task<PagedResult<StockCountDto>> ListAsync(PageRequest page, Guid? branchId, CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(user, branchId);
        var query = db.StockCounts.AsNoTracking().Where(x => scope == null || x.BranchId == scope);
        var total = await query.CountAsync(cancellationToken);
        var counts = await WithDetails(query).OrderByDescending(x => x.CreatedAt).ThenBy(x => x.Id)
            .Skip((page.NormalizedPage - 1) * page.NormalizedPageSize).Take(page.NormalizedPageSize).ToListAsync(cancellationToken);
        return PagedResult<StockCountDto>.From(counts.Select(Map).ToList(), page.NormalizedPage, page.NormalizedPageSize, total);
    }

    public async Task<StockCountDto> GetAsync(Guid id, CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(user, null);
        var count = await WithDetails(db.StockCounts.AsNoTracking()).SingleOrDefaultAsync(
            x => x.Id == id && (scope == null || x.BranchId == scope), cancellationToken)
            ?? throw new AppNotFoundException("The stock count was not found.");
        return Map(count);
    }

    public async Task<StockCountDto> SaveLinesAsync(Guid id, SaveStockCountLinesRequest request, CancellationToken cancellationToken)
    {
        var count = await FindAsync(id, cancellationToken);
        RequireStatus(count, Open);
        if (request.Lines.Select(x => x.BatchId).Distinct().Count() != request.Lines.Count)
        {
            throw new ValidationAppException("lines", "Each batch may appear only once.");
        }

        var lines = count.Lines.ToDictionary(x => x.BatchId);
        foreach (var progress in request.Lines)
        {
            if (!lines.TryGetValue(progress.BatchId, out var line))
            {
                throw new ValidationAppException("lines", "A saved line does not belong to this stock count.");
            }
            if (progress.Counted is < 0)
            {
                throw new ValidationAppException("lines", "Counted quantities cannot be negative.");
            }
            line.Counted = progress.Counted;
        }

        await db.SaveChangesAsync(cancellationToken);
        return Map(count);
    }

    public async Task<StockCountDto> StartAsync(StartStockCountRequest request, CancellationToken cancellationToken)
    {
        var branchId = ServiceHelpers.ResolveBranch(user, request.BranchId);
        var batchIds = request.BatchIds.Distinct().ToArray();
        if (batchIds.Length is < 1 or > 200)
        {
            throw new ValidationAppException("batchIds", "Select between 1 and 200 batches.");
        }

        var batches = await db.Batches.Include(x => x.Medicine).Include(x => x.Branch)
            .Where(x => x.BranchId == branchId && batchIds.Contains(x.Id) && !x.Medicine.IsArchived)
            .ToListAsync(cancellationToken);
        if (batches.Count != batchIds.Length)
        {
            throw new ValidationAppException("batchIds", "Each selected batch must belong to this branch and an active medicine.");
        }

        var count = new StockCount
        {
            Number = await numbers.NextAsync(DocumentDefaults.StockCount, cancellationToken),
            BranchId = branchId,
            Branch = batches[0].Branch,
            Status = Open,
            Note = request.Note?.Trim() ?? string.Empty,
            Lines = batches.Select(batch => new StockCountLine
            {
                BatchId = batch.Id, Batch = batch, BatchVersion = batch.Version, Expected = batch.QuantityOnHand
            }).ToList()
        };
        db.StockCounts.Add(count);
        WriteAudit(count, "Stock count started", $"{batches.Count} batches selected.");
        await db.SaveChangesAsync(cancellationToken);
        return Map(count);
    }

    public async Task<StockCountDto> SubmitAsync(Guid id, SubmitStockCountRequest request, CancellationToken cancellationToken)
    {
        var count = await FindAsync(id, cancellationToken);
        RequireStatus(count, Open);
        if (request.Lines.Count != count.Lines.Count ||
            request.Lines.Select(x => x.BatchId).Distinct().Count() != count.Lines.Count)
        {
            throw new ValidationAppException("lines", "Enter one counted quantity for every batch.");
        }

        var quantities = request.Lines.ToDictionary(x => x.BatchId, x => x.Counted);
        foreach (var line in count.Lines)
        {
            if (!quantities.TryGetValue(line.BatchId, out var quantity) || quantity < 0)
            {
                throw new ValidationAppException("lines", "Enter a valid counted quantity for every batch.");
            }
            line.Counted = quantity;
        }

        count.Status = Submitted;
        count.SubmittedAt = clock.UtcNow;
        count.SubmittedByUserId = user.RequireUserId();
        WriteAudit(count, "Stock count submitted", "Physical quantities submitted for approval.");
        await db.SaveChangesAsync(cancellationToken);
        return Map(count);
    }

    public async Task<StockCountDto> ApproveAsync(Guid id, CancellationToken cancellationToken)
    {
        var count = await FindAsync(id, cancellationToken);
        RequireStatus(count, Submitted);
        if (count.Lines.Any(line => line.Batch.Version != line.BatchVersion || line.Batch.Medicine.IsArchived))
        {
            throw new ConflictAppException("Stock changed after this count started. Cancel it and start a fresh count.");
        }

        var variances = count.Lines.Where(line => line.Counted != line.Expected).OrderBy(line => line.BatchId).ToList();
        for (var index = 0; index < variances.Count; index++)
        {
            var line = variances[index];
            var actual = line.Counted!.Value;
            line.Batch.QuantityOnHand = actual;
            db.StockAdjustments.Add(new StockAdjustment
            {
                Number = $"{count.Number}-{index + 1:D3}",
                BranchId = count.BranchId,
                BatchId = line.BatchId,
                MedicineId = line.Batch.MedicineId,
                Reason = AdjustmentReasons.CountCorrection,
                QuantityBefore = line.Expected,
                QuantityAfter = actual,
                QuantityDelta = actual - line.Expected,
                Note = $"Approved physical stock count {count.Number}.",
                LoggedAt = clock.UtcNow,
                LoggedByUserId = user.RequireUserId()
            });
        }

        count.Status = Approved;
        count.ApprovedAt = clock.UtcNow;
        count.ApprovedByUserId = user.RequireUserId();
        WriteAudit(count, "Stock count approved", $"{variances.Count} batch variances posted to inventory.");
        await db.SaveChangesAsync(cancellationToken);
        return Map(count);
    }

    public async Task<StockCountDto> CancelAsync(Guid id, CancellationToken cancellationToken)
    {
        var count = await FindAsync(id, cancellationToken);
        if (count.Status is not (Open or Submitted))
        {
            throw new ConflictAppException("Only an open or submitted count may be cancelled.");
        }

        count.Status = Cancelled;
        WriteAudit(count, "Stock count cancelled", "Stock count cancelled.");
        await db.SaveChangesAsync(cancellationToken);
        return Map(count);
    }

    private async Task<StockCount> FindAsync(Guid id, CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(user, null);
        return await WithDetails(db.StockCounts).SingleOrDefaultAsync(
            x => x.Id == id && (scope == null || x.BranchId == scope), cancellationToken)
            ?? throw new AppNotFoundException("The stock count was not found.");
    }

    private static IQueryable<StockCount> WithDetails(IQueryable<StockCount> query) =>
        query.Include(x => x.Branch).Include(x => x.Lines).ThenInclude(x => x.Batch).ThenInclude(x => x.Medicine);

    private static void RequireStatus(StockCount count, string status)
    {
        if (count.Status != status)
        {
            throw new ConflictAppException($"This action requires a stock count with status {status}.");
        }
    }

    private void WriteAudit(StockCount count, string action, string detail) =>
        audit.Write(action, "StockCount", count.Id.ToString(), detail, AuditCategories.WriteOff,
            AuditSeverities.Warning, count.Number);

    private static StockCountDto Map(StockCount count) => new(
        count.Id, count.Number, count.BranchId, count.Branch.Name, count.Status, count.Note,
        count.CreatedAt, count.SubmittedAt, count.ApprovedAt,
        count.Lines.OrderBy(line => line.Batch.Medicine.Generic).ThenBy(line => line.Batch.BatchNo)
            .Select(line => new StockCountLineDto(
                line.BatchId, line.Batch.BatchNo, line.Batch.Medicine.Generic, line.Expected, line.Counted))
            .ToList());
}
