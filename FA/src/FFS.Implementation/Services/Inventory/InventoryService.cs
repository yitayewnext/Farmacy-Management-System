using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Common;
using FFS.Implementation.Interfaces.Core;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Infrastructure.Models.Inventory;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Inventory;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Domain;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Inventory;

public sealed class InventoryService(
    IMedicineRepository medicines,
    IBatchRepository batches,
    IStockAdjustmentRepository adjustments,
    IBranchRepository branches,
    IStaffLookup staff,
    ISupplierLookup suppliers,
    ICurrentUserService currentUser,
    IDocumentNumberGenerator numbers,
    IAuditWriter audit,
    IClock clock,
    IUnitOfWork unitOfWork) : IInventoryService
{
    private const int ExpiringSoonDays = 90;
    private const int CriticalExpiryDays = 30;

    public async Task<PagedResult<MedicineDto>> ListMedicinesAsync(
        PageRequest page,
        string? search,
        string? category,
        string? schedule,
        string? stockState,
        Guid? branchId,
        bool includeArchived,
        CancellationToken cancellationToken)
    {
        var branch = ServiceHelpers.BranchFilter(currentUser, branchId);

        var catalogue = await medicines.ListAsync(
            search, category, schedule, includeArchived, cancellationToken);

        var snapshots = await SnapshotsAsync(
            catalogue.Select(x => x.Id).ToList(), branch, cancellationToken);
        var supplierNames = await SupplierNamesAsync(
            catalogue.Where(x => x.PreferredSupplierId != null).Select(x => x.PreferredSupplierId!.Value),
            cancellationToken);

        var mapped = catalogue
            .Select(medicine => Map(
                medicine,
                snapshots.GetValueOrDefault(medicine.Id),
                medicine.PreferredSupplierId is { } id ? supplierNames.GetValueOrDefault(id) : null))
            .ToList();

        if (!string.IsNullOrWhiteSpace(stockState))
        {
            mapped = mapped
                .Where(x => string.Equals(x.StockState, stockState, StringComparison.OrdinalIgnoreCase))
                .ToList();
        }

        var total = mapped.Count;
        var items = mapped
            .Skip((page.NormalizedPage - 1) * page.NormalizedPageSize)
            .Take(page.NormalizedPageSize)
            .ToList();

        return PagedResult<MedicineDto>.From(
            items, page.NormalizedPage, page.NormalizedPageSize, total);
    }

    public async Task<MedicineDetailDto> GetMedicineAsync(
        Guid id,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var branch = ServiceHelpers.BranchFilter(currentUser, branchId);

        var medicine = await medicines.FindAsync(id, includeArchived: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The medicine was not found.");

        var snapshots = await SnapshotsAsync([id], branch, cancellationToken);
        var supplierNames = await SupplierNamesAsync(
            medicine.PreferredSupplierId is { } onlySupplier ? [onlySupplier] : [],
            cancellationToken);

        var medicineBatches = await batches.ListForMedicineAsync(id, branch, cancellationToken);
        var batchSuppliers = await SupplierNamesAsync(
            medicineBatches.Where(x => x.SupplierId != null).Select(x => x.SupplierId!.Value),
            cancellationToken);

        var recentAdjustments = await adjustments.ListRecentAsync(id, branch, 10, cancellationToken);
        var adjustmentUsers = await UserNamesAsync(
            recentAdjustments.Select(x => x.LoggedByUserId),
            cancellationToken);

        return new MedicineDetailDto
        {
            Medicine = Map(
                medicine,
                snapshots.GetValueOrDefault(id),
                medicine.PreferredSupplierId is { } supplierId ? supplierNames.GetValueOrDefault(supplierId) : null),
            Batches = medicineBatches
                .Select(batch => MapBatch(
                    batch,
                    batch.SupplierId is { } sid ? batchSuppliers.GetValueOrDefault(sid) : null))
                .ToList(),
            RecentAdjustments = recentAdjustments
                .Select(adjustment => MapAdjustment(
                    adjustment,
                    adjustmentUsers.GetValueOrDefault(adjustment.LoggedByUserId)))
                .ToList()
        };
    }

    public async Task<MedicineDetailDto> GetMedicineByCodeAsync(
        string code,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var medicine = string.IsNullOrWhiteSpace(code)
            ? null
            : await medicines.FindByCodeAsync(code, cancellationToken);

        return medicine is null
            ? throw new AppNotFoundException("No active medicine has this barcode or SKU.")
            : await GetMedicineAsync(medicine.Id, branchId, cancellationToken);
    }

    public async Task<MedicineDto> CreateMedicineAsync(
        CreateMedicineRequest request,
        CancellationToken cancellationToken)
    {
        ValidateMedicine(request);

        var sku = request.Sku.Trim();
        if (sku.Length > 0 && await medicines.SkuExistsAsync(sku, cancellationToken: cancellationToken))
        {
            throw new ConflictAppException("Another medicine already uses this SKU.");
        }

        var barcode = request.Barcode.Trim();
        if (barcode.Length > 0 && await medicines.BarcodeExistsAsync(barcode, cancellationToken: cancellationToken))
        {
            throw new ConflictAppException("Another medicine already uses this barcode.");
        }

        if (request.PreferredSupplierId is { } supplierId &&
            !await suppliers.ExistsAsync(supplierId, cancellationToken))
        {
            throw new ValidationAppException("preferredSupplierId", "Choose an existing supplier.");
        }

        var medicine = new Medicine
        {
            Generic = request.Generic.Trim(),
            Brand = request.Brand.Trim(),
            Form = request.Form.Trim(),
            Strength = request.Strength.Trim(),
            Category = request.Category.Trim(),
            Schedule = request.Schedule.Trim().ToUpperInvariant(),
            ControlledSchedule = NormalizeControlledSchedule(request.ControlledSchedule),
            Sku = sku,
            Barcode = barcode,
            ReorderMin = request.ReorderMin,
            ReorderMax = request.ReorderMax,
            UnitsPerPack = request.UnitsPerPack ?? 1,
            PacksPerBox = request.PacksPerBox ?? 1,
            UnitPrice = request.UnitPrice,
            CostPrice = request.CostPrice,
            PreferredSupplierId = request.PreferredSupplierId,
            LeadTimeDays = request.LeadTimeDays,
            Shelf = request.Shelf.Trim(),
            Storage = request.Storage.Trim()
        };

        medicines.Add(medicine);

        if (request.OpeningStock is { } opening)
        {
            var branchId = ServiceHelpers.ResolveBranch(currentUser, opening.BranchId);
            await ServiceHelpers.LoadBranchAsync(branches, branchId, cancellationToken);
            ValidateOpeningStock(opening);

            if (await batches.ExistsAsync(branchId, medicine.Id, opening.BatchNo, cancellationToken: cancellationToken))
            {
                throw new ConflictAppException("A batch with this number already exists for the medicine.");
            }

            batches.Add(new Batch
            {
                MedicineId = medicine.Id,
                BranchId = branchId,
                BatchNo = opening.BatchNo.Trim(),
                Expiry = opening.Expiry,
                ReceivedQty = opening.Quantity,
                QuantityOnHand = opening.Quantity,
                UnitCost = opening.UnitCost,
                Location = opening.Location.Trim(),
                ReceivedAt = clock.UtcNow
            });
        }

        audit.Write("Medicine added", "Medicine", medicine.Id.ToString(),
            $"{medicine.Generic} {medicine.Strength} ({medicine.Brand}) was added to the catalogue.",
            AuditCategories.Pricing, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var snapshots = await SnapshotsAsync([medicine.Id], null, cancellationToken);
        var supplierNames = await SupplierNamesAsync(
            medicine.PreferredSupplierId is { } id ? [id] : [],
            cancellationToken);

        return Map(
            medicine,
            snapshots.GetValueOrDefault(medicine.Id),
            medicine.PreferredSupplierId is { } createdSupplier
                ? supplierNames.GetValueOrDefault(createdSupplier)
                : null);
    }

    public async Task<MedicineDto> UpdateMedicineAsync(
        Guid id,
        MedicineRequest request,
        CancellationToken cancellationToken)
    {
        ValidateMedicine(request);

        var medicine = await medicines.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The medicine was not found.");

        var sku = request.Sku.Trim();
        if (sku.Length > 0 &&
            await medicines.SkuExistsAsync(sku, id, cancellationToken))
        {
            throw new ConflictAppException("Another medicine already uses this SKU.");
        }

        var barcode = request.Barcode.Trim();
        if (barcode.Length > 0 &&
            await medicines.BarcodeExistsAsync(barcode, id, cancellationToken))
        {
            throw new ConflictAppException("Another medicine already uses this barcode.");
        }

        if (request.PreferredSupplierId is { } supplierId &&
            !await suppliers.ExistsAsync(supplierId, cancellationToken))
        {
            throw new ValidationAppException("preferredSupplierId", "Choose an existing supplier.");
        }

        medicine.Generic = request.Generic.Trim();
        medicine.Brand = request.Brand.Trim();
        medicine.Form = request.Form.Trim();
        medicine.Strength = request.Strength.Trim();
        medicine.Category = request.Category.Trim();
        medicine.Schedule = request.Schedule.Trim().ToUpperInvariant();
        medicine.ControlledSchedule = NormalizeControlledSchedule(request.ControlledSchedule);
        medicine.Sku = sku;
        medicine.Barcode = barcode;
        medicine.ReorderMin = request.ReorderMin;
        medicine.ReorderMax = request.ReorderMax;
        medicine.UnitsPerPack = request.UnitsPerPack ?? medicine.UnitsPerPack;
        medicine.PacksPerBox = request.PacksPerBox ?? medicine.PacksPerBox;
        medicine.UnitPrice = request.UnitPrice;
        medicine.CostPrice = request.CostPrice;
        medicine.PreferredSupplierId = request.PreferredSupplierId;
        medicine.LeadTimeDays = request.LeadTimeDays;
        medicine.Shelf = request.Shelf.Trim();
        medicine.Storage = request.Storage.Trim();

        audit.Write("Medicine updated", "Medicine", medicine.Id.ToString(),
            $"{medicine.Generic} {medicine.Strength} details were updated.",
            AuditCategories.Pricing, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var snapshots = await SnapshotsAsync([id], null, cancellationToken);
        var supplierNames = await SupplierNamesAsync(
            medicine.PreferredSupplierId is { } updatedSupplier ? [updatedSupplier] : [],
            cancellationToken);

        return Map(
            medicine,
            snapshots.GetValueOrDefault(id),
            medicine.PreferredSupplierId is { } savedSupplier
                ? supplierNames.GetValueOrDefault(savedSupplier)
                : null);
    }

    public async Task ArchiveMedicineAsync(Guid id, Guid? branchId, CancellationToken cancellationToken)
    {
        var branch = ServiceHelpers.BranchFilter(currentUser, branchId);

        var medicine = await medicines.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The medicine was not found.");

        var remaining = await batches.SumAvailableOnHandAsync(id, branch, cancellationToken);
        if (remaining > 0)
        {
            throw new BusinessRuleAppException(
                "Stock must be written off or transferred before the medicine is archived.");
        }

        medicine.IsArchived = true;

        audit.Write("Medicine archived", "Medicine", medicine.Id.ToString(),
            $"{medicine.Generic} {medicine.Strength} was archived.",
            AuditCategories.Pricing, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
    }

    public async Task<MedicineDto> RestoreMedicineAsync(Guid id, CancellationToken cancellationToken)
    {
        var medicine = await medicines.FindAsync(id, includeArchived: true, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The medicine was not found.");

        if (!medicine.IsArchived)
        {
            throw new BusinessRuleAppException("This medicine is not archived.");
        }

        medicine.IsArchived = false;
        audit.Write("Medicine restored", "Medicine", medicine.Id.ToString(),
            $"{medicine.Generic} {medicine.Strength} was restored to the catalogue.",
            AuditCategories.Pricing, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        var detail = await GetMedicineAsync(medicine.Id, null, cancellationToken);
        return detail.Medicine;
    }

    public async Task<BatchDto> GetBatchAsync(Guid id, CancellationToken cancellationToken)
    {
        var batch = await batches.FindByIdAsync(id, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The batch was not found.");
        ServiceHelpers.ResolveBranch(currentUser, batch.BranchId);

        var detail = await GetMedicineAsync(batch.MedicineId, batch.BranchId, cancellationToken);
        return detail.Batches.First(item => item.Id == id);
    }

    public async Task<BatchDto> UpdateBatchAsync(Guid id, UpdateBatchRequest request, CancellationToken cancellationToken)
    {
        var batch = await batches.FindByIdAsync(id, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The batch was not found.");
        ServiceHelpers.ResolveBranch(currentUser, batch.BranchId);

        var cost = MoneyMath.Round(request.UnitCost);
        var location = request.Location.Trim();
        var changes = new List<string>();
        if (batch.Expiry != request.Expiry) changes.Add($"expiry {batch.Expiry:yyyy-MM-dd} → {request.Expiry:yyyy-MM-dd}");
        if (batch.UnitCost != cost) changes.Add($"unit cost {batch.UnitCost} → {cost}");
        if (!string.Equals(batch.Location, location, StringComparison.Ordinal)) changes.Add($"location '{batch.Location}' → '{location}'");

        if (changes.Count > 0)
        {
            batch.Expiry = request.Expiry;
            batch.UnitCost = cost;
            batch.Location = location;

            // An expired batch must not stay sellable after a correction.
            if (batch.Expiry < clock.Today)
            {
                batch.Quarantined = true;
                changes.Add("quarantined because the corrected expiry has passed");
            }

            audit.Write("Batch corrected", "Batch", id.ToString(),
                $"{string.Join("; ", changes)} — {request.Reason.Trim()}",
                AuditCategories.Facility, AuditSeverities.Warning, batch.BatchNo);
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }

        var detail = await GetMedicineAsync(batch.MedicineId, batch.BranchId, cancellationToken);
        return detail.Batches.First(item => item.Id == id);
    }

    public async Task<PagedResult<BatchDto>> ListBatchesAsync(
        PageRequest page,
        Guid? medicineId,
        Guid? branchId,
        bool expiringOnly,
        CancellationToken cancellationToken)
    {
        var branch = ServiceHelpers.BranchFilter(currentUser, branchId);
        var horizon = clock.Today.AddDays(ExpiringSoonDays);

        var (batchItems, total) = await batches.ListPagedAsync(
            medicineId,
            branch,
            expiringOnly,
            horizon,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var supplierNames = await SupplierNamesAsync(
            batchItems.Where(x => x.SupplierId != null).Select(x => x.SupplierId!.Value),
            cancellationToken);

        return PagedResult<BatchDto>.From(
            batchItems
                .Select(batch => MapBatch(
                    batch,
                    batch.SupplierId is { } sid ? supplierNames.GetValueOrDefault(sid) : null))
                .ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<BatchDto> CreateBatchAsync(
        CreateBatchRequest request,
        CancellationToken cancellationToken)
    {
        if (request.Quantity <= 0)
        {
            throw new ValidationAppException("quantity", "Quantity must be greater than zero.");
        }

        if (request.UnitCost < 0)
        {
            throw new ValidationAppException("unitCost", "Unit cost cannot be negative.");
        }

        if (request.Expiry <= clock.Today)
        {
            throw new ValidationAppException("expiry", "Expiry must be in the future.");
        }

        var branchId = ServiceHelpers.ResolveBranch(currentUser, request.BranchId);
        var branch = await ServiceHelpers.LoadBranchAsync(branches, branchId, cancellationToken);

        var medicine = await medicines.FindAsync(
            request.MedicineId, tracking: true, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("medicineId", "Choose an active medicine.");

        if (await batches.ExistsAsync(branchId, medicine.Id, request.BatchNo, cancellationToken: cancellationToken))
        {
            throw new ConflictAppException("A batch with this number already exists for the medicine.");
        }

        if (request.SupplierId is { } supplierId &&
            !await suppliers.ExistsAsync(supplierId, cancellationToken))
        {
            throw new ValidationAppException("supplierId", "Choose an existing supplier.");
        }

        var quantity = InventoryQuantity.ToBase(medicine, request.Quantity, request.QuantityUnit);
        var batch = new Batch
        {
            MedicineId = medicine.Id,
            BranchId = branchId,
            SupplierId = request.SupplierId,
            BatchNo = request.BatchNo.Trim(),
            Expiry = request.Expiry,
            ReceivedQty = quantity,
            QuantityOnHand = quantity,
            UnitCost = request.UnitCost,
            Location = request.Location.Trim(),
            ReceivedAt = clock.UtcNow,
            Note = request.Note?.Trim() ?? string.Empty
        };

        batches.Add(batch);

        audit.Write("Stock received", "Batch", batch.Id.ToString(),
            $"{request.Quantity} x {medicine.Generic} {medicine.Strength} ({batch.BatchNo}) received.",
            AuditCategories.Pricing, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        batch.Medicine = medicine;
        batch.Branch = branch;
        var supplierNames = await SupplierNamesAsync(
            batch.SupplierId is { } sid ? [sid] : [],
            cancellationToken);

        return MapBatch(batch, batch.SupplierId is { } id ? supplierNames.GetValueOrDefault(id) : null);
    }

    public async Task<BatchDto> SetBatchQuarantineAsync(
        Guid id, bool quarantined, CancellationToken cancellationToken)
    {
        var batch = await batches.FindByIdAsync(id, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The batch was not found.");
        ServiceHelpers.ResolveBranch(currentUser, batch.BranchId);

        if (!quarantined && batch.Expiry < clock.Today)
        {
            throw new BusinessRuleAppException("Expired stock cannot be released from quarantine.");
        }

        if (batch.Quarantined != quarantined)
        {
            batch.Quarantined = quarantined;
            audit.Write(quarantined ? "Batch quarantined" : "Batch released", "Batch", id.ToString(),
                quarantined ? "Batch blocked from dispensing." : "Batch released from quarantine.",
                AuditCategories.Facility, AuditSeverities.Warning, batch.BatchNo);
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }

        var detail = await GetMedicineAsync(batch.MedicineId, batch.BranchId, cancellationToken);
        return detail.Batches.First(item => item.Id == id);
    }

    public async Task<PagedResult<StockAdjustmentDto>> ListAdjustmentsAsync(
        PageRequest page,
        Guid? medicineId,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var branch = ServiceHelpers.BranchFilter(currentUser, branchId);

        var (adjustmentItems, total) = await adjustments.ListPagedAsync(
            medicineId,
            branch,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var users = await UserNamesAsync(
            adjustmentItems.Select(x => x.LoggedByUserId),
            cancellationToken);

        return PagedResult<StockAdjustmentDto>.From(
            adjustmentItems
                .Select(adjustment => MapAdjustment(
                    adjustment,
                    users.GetValueOrDefault(adjustment.LoggedByUserId)))
                .ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<StockAdjustmentDto> CreateAdjustmentAsync(
        CreateAdjustmentRequest request,
        CancellationToken cancellationToken)
    {
        if (!AdjustmentReasons.IsValid(request.Reason))
        {
            throw new ValidationAppException(
                "reason",
                $"Choose one of: {string.Join(", ", AdjustmentReasons.All)}.");
        }

        if (request.QuantityDelta == 0)
        {
            throw new ValidationAppException("quantityDelta", "Enter the quantity change.");
        }

        var branchId = ServiceHelpers.ResolveBranch(currentUser, request.BranchId);

        var medicine = await medicines.FindAsync(
            request.MedicineId, tracking: true, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("medicineId", "Choose an active medicine.");

        if (request.BatchId is not { } batchId)
        {
            throw new ValidationAppException("batchId", "Choose the batch being adjusted.");
        }

        var batch = await batches.FindAsync(batchId, medicine.Id, branchId, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("batchId", "Choose a batch that belongs to this branch.");

        if (batch.Quarantined)
        {
            throw new BusinessRuleAppException("Quarantined stock cannot be adjusted.");
        }

        var before = batch.QuantityOnHand;
        var after = before + request.QuantityDelta;
        if (after < 0)
        {
            throw new BusinessRuleAppException(
                $"The batch only holds {before} unit(s), so it cannot be reduced by {Math.Abs(request.QuantityDelta)}.");
        }

        batch.QuantityOnHand = after;

        var adjustment = new StockAdjustment
        {
            Number = await numbers.NextAsync(DocumentDefaults.StockAdjustment, cancellationToken),
            MedicineId = medicine.Id,
            BatchId = batch.Id,
            BranchId = branchId,
            Reason = AdjustmentReasons.All.First(reason =>
                string.Equals(reason, request.Reason, StringComparison.OrdinalIgnoreCase)),
            QuantityDelta = request.QuantityDelta,
            QuantityBefore = before,
            QuantityAfter = after,
            Note = request.Note?.Trim() ?? string.Empty,
            LoggedAt = clock.UtcNow,
            LoggedByUserId = currentUser.RequireUserId()
        };

        adjustments.Add(adjustment);

        audit.Write("Stock adjusted", "Batch", batch.Id.ToString(),
            $"{medicine.Generic} {medicine.Strength} adjusted by {request.QuantityDelta:+0;-0} ({request.Reason}); {before} to {after}.",
            AuditCategories.WriteOff, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        return MapAdjustment(adjustment, currentUser.Name);
    }

    public async Task<InventoryKpiDto> GetKpisAsync(Guid? branchId, CancellationToken cancellationToken)
    {
        var branch = ServiceHelpers.BranchFilter(currentUser, branchId);
        var today = clock.Today;
        var horizon = today.AddDays(ExpiringSoonDays);

        var catalogue = await medicines.ListAsync(
            null, null, null, includeArchived: false, cancellationToken);

        var stockRows = await batches.StockRowsAsync(branch, cancellationToken);

        var usage = stockRows
            .Where(x => !x.Quarantined)
            .GroupBy(x => x.MedicineId)
            .ToDictionary(
                group => group.Key,
                group => group.Where(x => x.Expiry >= today).Sum(x => x.QuantityOnHand));

        var lowStock = 0;
        var outOfStock = 0;
        foreach (var medicine in catalogue)
        {
            var available = usage.GetValueOrDefault(medicine.Id);
            if (available <= 0)
            {
                outOfStock++;
            }
            else if (available <= medicine.ReorderMin)
            {
                lowStock++;
            }
        }

        return new InventoryKpiDto
        {
            TotalSkus = catalogue.Count,
            TotalUnits = stockRows
                .Where(x => !x.Quarantined && x.Expiry >= today)
                .Sum(x => x.QuantityOnHand),
            StockValue = stockRows
                .Where(x => !x.Quarantined && x.Expiry >= today)
                .Sum(x => x.QuantityOnHand * x.UnitCost),
            LowStockCount = lowStock,
            OutOfStockCount = outOfStock,
            ExpiringSoonCount = stockRows.Count(x =>
                !x.Quarantined &&
                x.QuantityOnHand > 0 &&
                x.Expiry >= today &&
                x.Expiry <= horizon),
            ExpiredBatchCount = stockRows.Count(x => x.QuantityOnHand > 0 && x.Expiry < today),
            QuarantinedBatchCount = stockRows.Count(x => x.Quarantined && x.QuantityOnHand > 0)
        };
    }

    public async Task<IReadOnlyList<ReorderSuggestionDto>> ReorderSuggestionsAsync(
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var branch = ServiceHelpers.BranchFilter(currentUser, branchId);

        var catalogue = await medicines.ListAsync(
            null, null, null, includeArchived: false, cancellationToken);

        var snapshots = await SnapshotsAsync(
            catalogue.Select(x => x.Id).ToList(), branch, cancellationToken);
        var supplierNames = await SupplierNamesAsync(
            catalogue.Where(x => x.PreferredSupplierId != null).Select(x => x.PreferredSupplierId!.Value),
            cancellationToken);

        return catalogue
            .Select(medicine => new
            {
                Medicine = medicine,
                Snapshot = snapshots.GetValueOrDefault(medicine.Id)
            })
            .Where(item => (item.Snapshot?.Available ?? 0) <= item.Medicine.ReorderMin)
            .Select(item =>
            {
                var available = item.Snapshot?.Available ?? 0;
                var suggested = Math.Max(item.Medicine.ReorderMax - available, item.Medicine.ReorderMin);
                return new ReorderSuggestionDto
                {
                    MedicineId = item.Medicine.Id,
                    Name = string.Join(' ', new[] { item.Medicine.Generic, item.Medicine.Brand }
                        .Where(part => !string.IsNullOrWhiteSpace(part))),
                    Strength = item.Medicine.Strength,
                    Available = available,
                    ReorderMin = item.Medicine.ReorderMin,
                    ReorderMax = item.Medicine.ReorderMax,
                    SuggestedQty = suggested,
                    EstimatedCost = suggested * item.Medicine.CostPrice,
                    PreferredSupplierId = item.Medicine.PreferredSupplierId,
                    PreferredSupplierName = item.Medicine.PreferredSupplierId is { } supplierId
                        ? supplierNames.GetValueOrDefault(supplierId)
                        : null,
                    LeadTimeDays = item.Medicine.LeadTimeDays,
                    StockState = State(available, item.Medicine.ReorderMin)
                };
            })
            .OrderBy(x => x.Available)
            .ToList();
    }

    private static void ValidateMedicine(MedicineRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Generic))
        {
            throw new ValidationAppException("generic", "The generic name is required.");
        }

        if (!DosageForms.IsValid(request.Form))
        {
            throw new ValidationAppException(
                "form",
                $"Choose one of: {string.Join(", ", DosageForms.All)}.");
        }

        if (!DrugSchedules.IsValid(request.Schedule))
        {
            throw new ValidationAppException("schedule", "Choose Rx or OTC.");
        }

        if (!string.IsNullOrWhiteSpace(request.ControlledSchedule) &&
            !ControlledSchedules.IsValid(request.ControlledSchedule))
        {
            throw new ValidationAppException(
                "controlledSchedule",
                $"Choose one of: {string.Join(", ", ControlledSchedules.All)} or leave it empty.");
        }

        if (request.ReorderMin < 0 || request.ReorderMax < 0 ||
            request.ReorderMax < request.ReorderMin)
        {
            throw new ValidationAppException(
                "reorderMax",
                "Reorder levels must be positive and the maximum must be at least the minimum.");
        }

        if (request.UnitPrice < 0 || request.CostPrice < 0)
        {
            throw new ValidationAppException("unitPrice", "Prices cannot be negative.");
        }

        if (request.LeadTimeDays < 0)
        {
            throw new ValidationAppException("leadTimeDays", "Lead time cannot be negative.");
        }
    }

    private void ValidateOpeningStock(OpeningBatchRequest opening)
    {
        if (string.IsNullOrWhiteSpace(opening.BatchNo))
        {
            throw new ValidationAppException("openingStock.batchNo", "Enter the batch number.");
        }

        if (opening.Quantity <= 0)
        {
            throw new ValidationAppException(
                "openingStock.quantity",
                "Opening quantity must be greater than zero.");
        }

        if (opening.Expiry <= clock.Today)
        {
            throw new ValidationAppException("openingStock.expiry", "Expiry must be in the future.");
        }

        if (opening.UnitCost < 0)
        {
            throw new ValidationAppException("openingStock.unitCost", "Unit cost cannot be negative.");
        }
    }

    private Task<IReadOnlyDictionary<Guid, MedicineStockSnapshot>> SnapshotsAsync(
        IReadOnlyCollection<Guid> medicineIds,
        Guid? branch,
        CancellationToken cancellationToken) =>
        batches.SnapshotsAsync(medicineIds, branch, clock.Today, cancellationToken);

    private Task<IReadOnlyDictionary<Guid, string>> SupplierNamesAsync(
        IEnumerable<Guid> supplierIds,
        CancellationToken cancellationToken) =>
        suppliers.NamesAsync(supplierIds.Distinct().ToList(), cancellationToken);

    private Task<IReadOnlyDictionary<Guid, string>> UserNamesAsync(
        IEnumerable<Guid> userIds,
        CancellationToken cancellationToken) =>
        staff.NamesAsync(userIds.Distinct().ToList(), cancellationToken);

    private static string NormalizeControlledSchedule(string? value) =>
        string.IsNullOrWhiteSpace(value)
            ? string.Empty
            : ControlledSchedules.All.First(schedule =>
                string.Equals(schedule, value, StringComparison.OrdinalIgnoreCase));

    private static string State(int available, int reorderMin) =>
        available <= 0 ? "out" : available <= reorderMin ? "low" : "in-stock";

    private string ExpiryState(DateOnly expiry, bool quarantined)
    {
        if (expiry < clock.Today)
        {
            return "expired";
        }

        if (quarantined)
        {
            return "quarantined";
        }

        var days = expiry.DayNumber - clock.Today.DayNumber;
        return days <= CriticalExpiryDays
            ? "critical"
            : days <= ExpiringSoonDays
                ? "near"
                : "healthy";
    }

    private MedicineDto Map(Medicine medicine, MedicineStockSnapshot? snapshot, string? supplierName)
    {
        var available = snapshot?.Available ?? 0;
        return new MedicineDto
        {
            Id = medicine.Id,
            Generic = medicine.Generic,
            Brand = medicine.Brand,
            Form = medicine.Form,
            Strength = medicine.Strength,
            Category = medicine.Category,
            Schedule = medicine.Schedule,
            ControlledSchedule = medicine.ControlledSchedule,
            Sku = medicine.Sku,
            Barcode = medicine.Barcode,
            ReorderMin = medicine.ReorderMin,
            ReorderMax = medicine.ReorderMax,
            UnitsPerPack = medicine.UnitsPerPack,
            PacksPerBox = medicine.PacksPerBox,
            UnitPrice = medicine.UnitPrice,
            CostPrice = medicine.CostPrice,
            PreferredSupplierId = medicine.PreferredSupplierId,
            PreferredSupplierName = supplierName,
            LeadTimeDays = medicine.LeadTimeDays,
            Shelf = medicine.Shelf,
            Storage = medicine.Storage,
            OnHand = snapshot?.OnHand ?? 0,
            Available = available,
            BatchCount = snapshot?.BatchCount ?? 0,
            EarliestExpiry = snapshot?.EarliestExpiry,
            StockState = State(available, medicine.ReorderMin),
            IsArchived = medicine.IsArchived
        };
    }

    private BatchDto MapBatch(Batch batch, string? supplierName) => new()
    {
        Id = batch.Id,
        MedicineId = batch.MedicineId,
        MedicineName = batch.Medicine is null
            ? string.Empty
            : $"{batch.Medicine.Generic} {batch.Medicine.Strength}".Trim(),
        BranchId = batch.BranchId,
        BranchName = batch.Branch?.Name ?? string.Empty,
        BatchNo = batch.BatchNo,
        Expiry = batch.Expiry,
        ExpiryState = ExpiryState(batch.Expiry, batch.Quarantined),
        ReceivedQty = batch.ReceivedQty,
        QuantityOnHand = batch.QuantityOnHand,
        UnitCost = batch.UnitCost,
        Location = batch.Location,
        ReceivedAt = batch.ReceivedAt,
        Quarantined = batch.Quarantined,
        SupplierId = batch.SupplierId,
        SupplierName = supplierName
    };

    private static StockAdjustmentDto MapAdjustment(
        StockAdjustment adjustment,
        string? loggedByName) => new()
    {
        Id = adjustment.Id,
        Number = adjustment.Number,
        MedicineId = adjustment.MedicineId,
        MedicineName = adjustment.Medicine is null
            ? string.Empty
            : $"{adjustment.Medicine.Generic} {adjustment.Medicine.Strength}".Trim(),
        BatchId = adjustment.BatchId,
        BatchNo = adjustment.Batch?.BatchNo ?? string.Empty,
        BranchId = adjustment.BranchId,
        BranchName = adjustment.Branch?.Name ?? string.Empty,
        Reason = adjustment.Reason,
        QuantityDelta = adjustment.QuantityDelta,
        QuantityBefore = adjustment.QuantityBefore,
        QuantityAfter = adjustment.QuantityAfter,
        Note = adjustment.Note,
        LoggedAt = adjustment.LoggedAt,
        LoggedByName = loggedByName ?? string.Empty
    };
}
