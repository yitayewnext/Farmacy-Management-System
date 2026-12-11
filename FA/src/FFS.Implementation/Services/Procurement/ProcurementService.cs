using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Common;
using FFS.Implementation.Interfaces.Core;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Implementation.Interfaces.Procurement;
using FFS.Infrastructure.Models.Procurement;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Procurement;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Domain;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Procurement;

public sealed class ProcurementService(
    ISupplierRepository supplierStore,
    IPurchaseOrderRepository purchaseOrderStore,
    IGoodsReceiptRepository goodsReceiptStore,
    IPurchaseReturnRepository purchaseReturnStore,
    IProcurementQuery procurement,
    IMedicineRepository medicineStore,
    IBatchRepository batchStore,
    IBranchRepository branchStore,
    IBranchLookup branchLookup,
    IStaffLookup staff,
    ICurrentUserService currentUser,
    IDocumentNumberGenerator numbers,
    IAuditWriter audit,
    IClock clock,
    IUnitOfWork unitOfWork) : IProcurementService
{
    public async Task<PagedResult<SupplierDto>> ListSuppliersAsync(
        PageRequest page,
        string? search,
        string? status,
        bool archived,
        CancellationToken cancellationToken)
    {
        var (suppliers, total) = await supplierStore.SearchAsync(
            search,
            status,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            includeCatalog: true,
            archived: archived,
            cancellationToken: cancellationToken);

        return PagedResult<SupplierDto>.From(
            suppliers.Select(MapSupplier).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<SupplierDto> GetSupplierAsync(Guid id, CancellationToken cancellationToken)
    {
        var supplier = await supplierStore.FindAsync(
                id,
                includeCatalog: true,
                includeArchived: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The supplier was not found.");

        return MapSupplier(supplier);
    }

    public async Task<SupplierDto> CreateSupplierAsync(
        SupplierRequest request,
        CancellationToken cancellationToken)
    {
        ValidateSupplier(request);

        var supplier = new Supplier
        {
            Code = await numbers.NextAsync(DocumentDefaults.Supplier, cancellationToken)
        };

        Apply(supplier, request);
        supplierStore.Add(supplier);
        await ApplyCatalogAsync(supplier, request.CatalogMedicineIds, cancellationToken);

        audit.Write("Supplier added", "Supplier", supplier.Id.ToString(),
            $"{supplier.Name} ({supplier.Code}) was added.",
            AuditCategories.Finance, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetSupplierAsync(supplier.Id, cancellationToken);
    }

    public async Task<SupplierDto> UpdateSupplierAsync(
        Guid id,
        SupplierRequest request,
        CancellationToken cancellationToken)
    {
        ValidateSupplier(request);

        var supplier = await supplierStore.FindAsync(
                id,
                includeCatalog: true,
                tracking: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The supplier was not found.");

        Apply(supplier, request);
        await ApplyCatalogAsync(supplier, request.CatalogMedicineIds, cancellationToken);

        audit.Write("Supplier updated", "Supplier", supplier.Id.ToString(),
            $"{supplier.Name} ({supplier.Code}) details were updated.",
            AuditCategories.Finance, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetSupplierAsync(id, cancellationToken);
    }

    public async Task<SupplierDto> SetSupplierStatusAsync(
        Guid id,
        SetSupplierStatusRequest request,
        CancellationToken cancellationToken)
    {
        if (!SupplierStatuses.All.Contains(request.Status ?? string.Empty, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationAppException("status", "Choose active or on-hold.");
        }

        var supplier = await supplierStore.FindAsync(
                id,
                tracking: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The supplier was not found.");

        supplier.Status = SupplierStatuses.Active.Equals(request.Status, StringComparison.OrdinalIgnoreCase)
            ? SupplierStatuses.Active
            : SupplierStatuses.OnHold;

        audit.Write("Supplier status changed", "Supplier", supplier.Id.ToString(),
            $"{supplier.Name} is now {supplier.Status}.",
            AuditCategories.Finance, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetSupplierAsync(id, cancellationToken);
    }

    public async Task<SupplierDto> ArchiveSupplierAsync(Guid id, CancellationToken cancellationToken)
    {
        var supplier = await supplierStore.FindAsync(id, includeArchived: true, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The supplier was not found.");
        if (supplier.IsArchived)
        {
            throw new ConflictAppException("This supplier is already archived.");
        }

        if (await purchaseOrderStore.AnyOpenForSupplierAsync(id, cancellationToken))
        {
            throw new BusinessRuleAppException("Receive or cancel this supplier's open purchase orders before archiving it.");
        }

        supplier.IsArchived = true;
        audit.Write("Supplier archived", "Supplier", supplier.Id.ToString(),
            $"{supplier.Name} ({supplier.Code}) was archived.",
            AuditCategories.Finance, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetSupplierAsync(id, cancellationToken);
    }

    public async Task<SupplierDto> RestoreSupplierAsync(Guid id, CancellationToken cancellationToken)
    {
        var supplier = await supplierStore.FindAsync(id, includeArchived: true, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The supplier was not found.");
        if (!supplier.IsArchived)
        {
            throw new ConflictAppException("This supplier is not archived.");
        }

        supplier.IsArchived = false;
        audit.Write("Supplier restored", "Supplier", supplier.Id.ToString(),
            $"{supplier.Name} ({supplier.Code}) was restored.",
            AuditCategories.Finance, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetSupplierAsync(id, cancellationToken);
    }

    public async Task<PurchaseOrderDto> UpdatePurchaseOrderAsync(
        Guid id,
        CreatePurchaseOrderRequest request,
        CancellationToken cancellationToken)
    {
        var order = await purchaseOrderStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The purchase order was not found.");
        EnsureOrderVisible(order);
        order.EnsureEditable();

        var lines = NormalizeOrderLines(request.Lines);
        if (request.ExpectedAt < clock.Today)
        {
            throw new ValidationAppException("expectedAt", "The expected date cannot be in the past.");
        }

        var supplier = await supplierStore.FindAsync(request.SupplierId, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("supplierId", "Choose an existing supplier.");
        if (string.Equals(supplier.Status, SupplierStatuses.OnHold, StringComparison.OrdinalIgnoreCase))
        {
            throw new BusinessRuleAppException("This supplier is on hold and cannot receive new orders.");
        }

        await EnsureMedicinesAsync(lines.Select(x => x.MedicineId), cancellationToken);

        var branchId = ServiceHelpers.ResolveBranch(currentUser, request.BranchId ?? order.BranchId);
        await ServiceHelpers.LoadBranchAsync(branchStore, branchId, cancellationToken);

        order.SupplierId = supplier.Id;
        order.BranchId = branchId;
        order.ExpectedAt = request.ExpectedAt;
        order.Note = request.Note?.Trim() ?? string.Empty;

        var wanted = lines.ToDictionary(x => x.MedicineId);
        foreach (var existing in order.Lines.Where(x => !wanted.ContainsKey(x.MedicineId)).ToList())
        {
            order.Lines.Remove(existing);
        }

        foreach (var line in lines)
        {
            var existing = order.Lines.FirstOrDefault(x => x.MedicineId == line.MedicineId);
            if (existing is null)
            {
                order.Lines.Add(new PurchaseOrderLine
                {
                    MedicineId = line.MedicineId,
                    OrderedQty = line.OrderedQty,
                    UnitCost = line.UnitCost
                });
            }
            else
            {
                existing.OrderedQty = line.OrderedQty;
                existing.UnitCost = line.UnitCost;
            }
        }

        audit.Write("Purchase order updated", "PurchaseOrder", order.Id.ToString(),
            $"{order.Number} draft updated: {lines.Count} line(s), {lines.Sum(x => x.OrderedQty)} unit(s).",
            AuditCategories.Finance, AuditSeverities.Info, order.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetPurchaseOrderAsync(order.Id, cancellationToken);
    }

    public async Task<PurchaseReturnDto> CancelPurchaseReturnAsync(
        Guid id,
        CancelPurchaseReturnRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Reason))
        {
            throw new ValidationAppException("reason", "Enter why the return is being cancelled.");
        }

        var purchaseReturn = await purchaseReturnStore.FindAsync(id, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The purchase return was not found.");

        var batch = await batchStore.FindByIdAsync(purchaseReturn.BatchId, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The returned batch was not found.");
        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) && currentUser.BranchId != batch.BranchId)
        {
            throw new ForbiddenAppException("You can only cancel returns raised from your assigned branch.");
        }

        purchaseReturn.Cancel(request.Reason);
        batch.QuantityOnHand += purchaseReturn.Quantity;

        audit.Write("Purchase return cancelled", "PurchaseReturn", purchaseReturn.Id.ToString(),
            $"{purchaseReturn.Number} cancelled; {purchaseReturn.Quantity} unit(s) put back on {batch.BatchNo}. Reason: {request.Reason.Trim()}",
            AuditCategories.WriteOff, AuditSeverities.Warning, purchaseReturn.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapReturn(purchaseReturn);
    }

    public async Task<PagedResult<PurchaseOrderDto>> ListPurchaseOrdersAsync(
        PageRequest page,
        string? status,
        Guid? supplierId,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var (orders, total) = await purchaseOrderStore.ListAsync(
            status,
            supplierId,
            ServiceHelpers.BranchFilter(currentUser, branchId),
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var creators = await UserNamesAsync(orders.Select(x => x.CreatedByUserId), cancellationToken);
        return PagedResult<PurchaseOrderDto>.From(
            orders.Select(order => MapOrder(order, creators)).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<PurchaseOrderDto> GetPurchaseOrderAsync(Guid id, CancellationToken cancellationToken)
    {
        var order = await purchaseOrderStore.FindAsync(id, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The purchase order was not found.");
        EnsureOrderVisible(order);

        var creators = await UserNamesAsync([order.CreatedByUserId], cancellationToken);
        return MapOrder(order, creators);
    }

    public async Task<PurchaseOrderDto> CreatePurchaseOrderAsync(
        CreatePurchaseOrderRequest request,
        CancellationToken cancellationToken)
    {
        var lines = NormalizeOrderLines(request.Lines);

        if (request.ExpectedAt < clock.Today)
        {
            throw new ValidationAppException("expectedAt", "The expected date cannot be in the past.");
        }

        var supplier = await supplierStore.FindAsync(request.SupplierId, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("supplierId", "Choose an existing supplier.");

        if (string.Equals(supplier.Status, SupplierStatuses.OnHold, StringComparison.OrdinalIgnoreCase))
        {
            throw new BusinessRuleAppException("This supplier is on hold and cannot receive new orders.");
        }

        await EnsureMedicinesAsync(lines.Select(x => x.MedicineId), cancellationToken);

        var branchId = ServiceHelpers.ResolveBranch(currentUser, request.BranchId);
        await ServiceHelpers.LoadBranchAsync(branchStore, branchId, cancellationToken);

        var order = new PurchaseOrder
        {
            Number = await numbers.NextAsync(DocumentDefaults.PurchaseOrder, cancellationToken),
            SupplierId = supplier.Id,
            BranchId = branchId,
            Status = PurchaseOrderStatuses.Draft,
            ExpectedAt = request.ExpectedAt,
            Note = request.Note?.Trim() ?? string.Empty
        };

        foreach (var line in lines)
        {
            order.Lines.Add(new PurchaseOrderLine
            {
                MedicineId = line.MedicineId,
                OrderedQty = line.OrderedQty,
                UnitCost = line.UnitCost
            });
        }

        purchaseOrderStore.Add(order);

        var orderValue = MoneyMath.Round(lines.Sum(x => x.OrderedQty * x.UnitCost));
        if (supplier.CreditLimit > 0 && orderValue > supplier.CreditAvailable)
        {
            audit.Write("Supplier credit limit exceeded", "PurchaseOrder", order.Id.ToString(),
                $"{order.Number} for {orderValue} exceeds the {supplier.CreditAvailable} credit available with {supplier.Name}.",
                AuditCategories.Finance, AuditSeverities.Warning, order.Number);
        }

        audit.Write("Purchase order created", "PurchaseOrder", order.Id.ToString(),
            $"{order.Number} raised with {supplier.Name} for {lines.Sum(x => x.OrderedQty)} unit(s).",
            AuditCategories.Finance, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetPurchaseOrderAsync(order.Id, cancellationToken);
    }

    public async Task<PurchaseOrderDto> SendPurchaseOrderAsync(Guid id, CancellationToken cancellationToken)
    {
        var order = await purchaseOrderStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The purchase order was not found.");

        EnsureOrderVisible(order);
        order.Send();

        audit.Write("Purchase order sent", "PurchaseOrder", order.Id.ToString(),
            $"{order.Number} was sent to the supplier.",
            AuditCategories.Finance, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetPurchaseOrderAsync(id, cancellationToken);
    }

    public async Task<PurchaseOrderDto> CancelPurchaseOrderAsync(
        Guid id,
        CancelPurchaseOrderRequest request,
        CancellationToken cancellationToken)
    {
        var order = await purchaseOrderStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The purchase order was not found.");

        EnsureOrderVisible(order);
        order.Cancel(clock.UtcNow, request.Reason);

        audit.Write("Purchase order cancelled", "PurchaseOrder", order.Id.ToString(),
            $"{order.Number} was cancelled.",
            AuditCategories.Finance, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetPurchaseOrderAsync(id, cancellationToken);
    }

    public async Task<PagedResult<GoodsReceiptDto>> ListGoodsReceiptsAsync(
        PageRequest page,
        Guid? supplierId,
        Guid? purchaseOrderId,
        CancellationToken cancellationToken)
    {
        var (receipts, total) = await goodsReceiptStore.ListAsync(
            supplierId,
            purchaseOrderId,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var context = await ContextAsync(receipts, cancellationToken);
        return PagedResult<GoodsReceiptDto>.From(
            receipts.Select(receipt => MapReceipt(receipt, context)).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<GoodsReceiptDto> GetGoodsReceiptAsync(Guid id, CancellationToken cancellationToken)
    {
        var receipt = await goodsReceiptStore.FindAsync(id, cancellationToken)
            ?? throw new AppNotFoundException("The goods receipt was not found.");

        var context = await ContextAsync([receipt], cancellationToken);
        return MapReceipt(receipt, context);
    }

    public async Task<GoodsReceiptDto> CreateGoodsReceiptAsync(
        CreateGoodsReceiptRequest request,
        CancellationToken cancellationToken)
    {
        if (request.Lines.Count == 0)
        {
            throw new ValidationAppException("lines", "Add at least one received line.");
        }

        if (request.Lines.Any(line => line.Quantity <= 0))
        {
            throw new ValidationAppException("lines", "Every received quantity must be greater than zero.");
        }

        if (request.Lines.Any(line => line.UnitCost < 0))
        {
            throw new ValidationAppException("lines", "Unit costs cannot be negative.");
        }

        if (request.Lines.Any(line => line.Expiry <= clock.Today))
        {
            throw new ValidationAppException("lines", "Expired stock cannot be received.");
        }

        if (request.Lines.Any(line => string.IsNullOrWhiteSpace(line.BatchNo)))
        {
            throw new ValidationAppException("lines", "Every received line needs a batch number.");
        }

        var branchId = ServiceHelpers.ResolveBranch(currentUser, request.BranchId);
        await ServiceHelpers.LoadBranchAsync(branchStore, branchId, cancellationToken);

        PurchaseOrder? order = null;
        Guid supplierId;

        if (request.PurchaseOrderId is { } purchaseOrderId)
        {
            order = await purchaseOrderStore.FindAsync(
                    purchaseOrderId,
                    tracking: true,
                    cancellationToken: cancellationToken)
                ?? throw new ValidationAppException("purchaseOrderId", "The purchase order was not found.");

            if (order.BranchId != branchId)
            {
                throw new BusinessRuleAppException("This purchase order is for another branch.");
            }

            if (order.Status is not (PurchaseOrderStatuses.Sent or PurchaseOrderStatuses.Partial))
            {
                throw new BusinessRuleAppException(
                    "Only sent or partially received purchase orders accept deliveries.");
            }

            supplierId = order.SupplierId;
        }
        else
        {
            if (request.SupplierId is not { } supplierIdValue)
            {
                throw new ValidationAppException(
                    "supplierId",
                    "Choose the supplier for this delivery.");
            }

            supplierId = supplierIdValue;
        }

        var supplier = await supplierStore.FindAsync(supplierId, tracking: true, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("supplierId", "Choose an existing supplier.");

        await EnsureMedicinesAsync(request.Lines.Select(x => x.MedicineId), cancellationToken);

        var receipt = new GoodsReceipt
        {
            Number = await numbers.NextAsync(DocumentDefaults.GoodsReceipt, cancellationToken),
            PurchaseOrderId = order?.Id,
            SupplierId = supplier.Id,
            BranchId = branchId,
            ReceivedAt = clock.UtcNow,
            ReceivedByUserId = currentUser.RequireUserId(),
            Note = request.Note?.Trim() ?? string.Empty
        };

        goodsReceiptStore.Add(receipt);

        foreach (var line in request.Lines)
        {
            if (order is not null)
            {
                order.RecordReceipt(line.MedicineId, line.Quantity);
            }

            var batchNo = line.BatchNo.Trim();
            var existing = await batchStore.FindByNumberAsync(
                branchId,
                line.MedicineId,
                batchNo,
                tracking: true,
                cancellationToken);

            FFS.Infrastructure.Models.Inventory.Batch batch;
            if (existing is not null)
            {
                if (existing.Expiry != line.Expiry)
                {
                    throw new ConflictAppException(
                        $"Batch {batchNo} already exists with a different expiry date.");
                }

                if (existing.Quarantined)
                {
                    throw new BusinessRuleAppException(
                        $"Batch {batchNo} is quarantined and cannot receive new stock.");
                }

                existing.QuantityOnHand += line.Quantity;
                existing.ReceivedQty += line.Quantity;
                existing.UnitCost = line.UnitCost;
                if (!string.IsNullOrWhiteSpace(line.Shelf))
                {
                    existing.Location = line.Shelf.Trim();
                }

                batch = existing;
            }
            else
            {
                batch = new FFS.Infrastructure.Models.Inventory.Batch
                {
                    MedicineId = line.MedicineId,
                    BranchId = branchId,
                    SupplierId = supplier.Id,
                    GoodsReceiptId = receipt.Id,
                    BatchNo = batchNo,
                    Expiry = line.Expiry,
                    ReceivedQty = line.Quantity,
                    QuantityOnHand = line.Quantity,
                    UnitCost = line.UnitCost,
                    Location = line.Shelf.Trim(),
                    ReceivedAt = clock.UtcNow
                };

                batchStore.Add(batch);
            }

            receipt.Lines.Add(new GoodsReceiptLine
            {
                MedicineId = line.MedicineId,
                BatchId = batch.Id,
                BatchNo = batchNo,
                MfgDate = line.MfgDate,
                Expiry = line.Expiry,
                Quantity = line.Quantity,
                UnitCost = line.UnitCost,
                Shelf = line.Shelf.Trim()
            });
        }

        if (order is not null)
        {
            order.MarkReceiptStatus();
            supplier.RecordOrderDelivery(clock.Today <= order.ExpectedAt);
        }

        supplier.RecordPurchase(MoneyMath.Round(receipt.Lines.Sum(x => x.Quantity * x.UnitCost)));

        var totalUnits = request.Lines.Sum(x => x.Quantity);
        audit.Write("Goods received", "GoodsReceipt", receipt.Id.ToString(),
            $"{receipt.Number}: {totalUnits} unit(s) received from {supplier.Name}.",
            AuditCategories.Finance, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetGoodsReceiptAsync(receipt.Id, cancellationToken);
    }

    public async Task<PagedResult<PurchaseReturnDto>> ListPurchaseReturnsAsync(
        PageRequest page,
        Guid? supplierId,
        string? status,
        CancellationToken cancellationToken)
    {
        var (returns, total) = await purchaseReturnStore.ListAsync(
            supplierId,
            status,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        return PagedResult<PurchaseReturnDto>.From(
            returns.Select(MapReturn).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<PurchaseReturnDto> CreatePurchaseReturnAsync(
        CreatePurchaseReturnRequest request,
        CancellationToken cancellationToken)
    {
        if (!PurchaseReturnReasons.IsValid(request.Reason))
        {
            throw new ValidationAppException(
                "reason",
                $"Choose one of: {string.Join(", ", PurchaseReturnReasons.All)}.");
        }

        if (request.Quantity <= 0)
        {
            throw new ValidationAppException("quantity", "Quantity must be greater than zero.");
        }

        var batch = await batchStore.FindByIdAsync(
                request.BatchId,
                tracking: true,
                cancellationToken)
            ?? throw new ValidationAppException("batchId", "Choose an existing batch.");

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) &&
            currentUser.BranchId != batch.BranchId)
        {
            throw new ForbiddenAppException("You can only return stock from your assigned branch.");
        }

        if (batch.QuantityOnHand < request.Quantity)
        {
            throw new BusinessRuleAppException(
                $"The batch only holds {batch.QuantityOnHand} unit(s).");
        }

        var supplier = await supplierStore.FindAsync(request.SupplierId, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("supplierId", "Choose an existing supplier.");

        batch.QuantityOnHand -= request.Quantity;

        var purchaseReturn = new PurchaseReturn
        {
            Number = await numbers.NextAsync(DocumentDefaults.PurchaseReturn, cancellationToken),
            SupplierId = supplier.Id,
            MedicineId = batch.MedicineId,
            BatchId = batch.Id,
            BatchNo = batch.BatchNo,
            Quantity = request.Quantity,
            UnitValue = batch.UnitCost,
            Reason = PurchaseReturnReasons.All.First(reason =>
                string.Equals(reason, request.Reason, StringComparison.OrdinalIgnoreCase)),
            Status = PurchaseReturnStatuses.Pending,
            Note = request.Note?.Trim() ?? string.Empty
        };

        purchaseReturnStore.Add(purchaseReturn);

        audit.Write("Purchase return raised", "PurchaseReturn", purchaseReturn.Id.ToString(),
            $"{purchaseReturn.Number}: {request.Quantity} unit(s) of {batch.BatchNo} returned to {supplier.Name}.",
            AuditCategories.WriteOff, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var created = await purchaseReturnStore.FindAsync(
                purchaseReturn.Id,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The purchase return was not found.");

        return MapReturn(created);
    }

    public async Task<PurchaseReturnDto> CreditPurchaseReturnAsync(
        Guid id,
        CreditPurchaseReturnRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.CreditNote))
        {
            throw new ValidationAppException("creditNote", "Enter the supplier credit note number.");
        }

        var purchaseReturn = await purchaseReturnStore.FindAsync(
                id,
                tracking: true,
                cancellationToken)
            ?? throw new AppNotFoundException("The purchase return was not found.");

        purchaseReturn.Credit(request.CreditNote);

        var supplier = await supplierStore.FindAsync(
            purchaseReturn.SupplierId,
            includeArchived: true,
            tracking: true,
            cancellationToken: cancellationToken);
        supplier?.RecordSettlement(MoneyMath.Round(purchaseReturn.Quantity * purchaseReturn.UnitValue));

        audit.Write("Purchase return credited", "PurchaseReturn", purchaseReturn.Id.ToString(),
            $"{purchaseReturn.Number} credited against {purchaseReturn.CreditNote}.",
            AuditCategories.Finance, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapReturn(purchaseReturn);
    }

    public async Task<ProcurementKpiDto> GetKpisAsync(CancellationToken cancellationToken)
    {
        var monthStart = new DateTimeOffset(
            clock.Today.Year, clock.Today.Month, 1, 0, 0, 0, TimeSpan.Zero);

        var inputs = await procurement.KpiInputsAsync(monthStart, cancellationToken);
        var suppliers = inputs.SupplierStatuses;

        return new ProcurementKpiDto
        {
            SupplierCount = suppliers.Count,
            ActiveSupplierCount = suppliers.Count(status =>
                string.Equals(status, SupplierStatuses.Active, StringComparison.OrdinalIgnoreCase)),
            OpenPurchaseOrders = inputs.OpenOrderCount,
            OpenPurchaseValue = MoneyMath.Round(inputs.OpenOrderValue),
            ReceiptsThisMonth = inputs.MonthlyReceipts.Count,
            PurchaseValueThisMonth = MoneyMath.Round(inputs.MonthlyReceipts.Sum(x => x.Value)),
            PendingReturns = inputs.PendingReturns.Count,
            ReturnValue = MoneyMath.Round(inputs.PendingReturns.Sum(x => x.Quantity * x.UnitValue))
        };
    }

    private static void ValidateSupplier(SupplierRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            throw new ValidationAppException("name", "The supplier name is required.");
        }

        if (request.CreditLimit < 0)
        {
            throw new ValidationAppException("creditLimit", "Credit limit cannot be negative.");
        }

        if (request.LeadTimeDays < 0)
        {
            throw new ValidationAppException("leadTimeDays", "Lead time cannot be negative.");
        }

        if (!string.IsNullOrWhiteSpace(request.PaymentMethod) &&
            !SupplierPaymentMethods.IsValid(request.PaymentMethod))
        {
            throw new ValidationAppException(
                "paymentMethod",
                $"Choose one of: {string.Join(", ", SupplierPaymentMethods.All)}.");
        }
    }

    private static void Apply(Supplier supplier, SupplierRequest request)
    {
        supplier.Name = request.Name.Trim();
        supplier.ContactPerson = request.ContactPerson.Trim();
        supplier.Phone = request.Phone.Trim();
        supplier.Email = request.Email.Trim();
        supplier.Address = request.Address.Trim();
        supplier.Tin = request.Tin.Trim();
        supplier.Licence = request.Licence.Trim();
        supplier.Terms = request.Terms.Trim();
        supplier.CreditLimit = request.CreditLimit;
        supplier.PaymentMethod = request.PaymentMethod.Trim();
        supplier.BankAccount = request.BankAccount.Trim();
        supplier.Status = SupplierStatuses.Active.Equals(request.Status, StringComparison.OrdinalIgnoreCase)
            ? SupplierStatuses.Active
            : SupplierStatuses.OnHold;
        supplier.LeadTimeDays = request.LeadTimeDays;
        supplier.Notes = request.Notes?.Trim() ?? string.Empty;
    }

    private async Task ApplyCatalogAsync(
        Supplier supplier,
        IReadOnlyList<Guid> medicineIds,
        CancellationToken cancellationToken)
    {
        var ids = medicineIds.Distinct().ToList();
        if (ids.Count > 0)
        {
            var existing = await medicineStore.ListByIdsAsync(ids, cancellationToken: cancellationToken);

            if (existing.Count != ids.Count)
            {
                throw new ValidationAppException(
                    "catalogMedicineIds",
                    "One or more selected medicines no longer exist.");
            }
        }

        var stale = supplier.Catalog.Where(value => !ids.Contains(value.MedicineId)).ToList();
        foreach (var entry in stale)
        {
            supplier.Catalog.Remove(entry);
            supplierStore.RemoveCatalogEntry(entry);
        }

        var known = supplier.Catalog.Select(value => value.MedicineId).ToHashSet();
        foreach (var id in ids.Where(value => !known.Contains(value)))
        {
            var entry = new SupplierCatalogEntry { SupplierId = supplier.Id, MedicineId = id };
            supplier.Catalog.Add(entry);
            supplierStore.AddCatalogEntry(entry);
        }
    }

    private static List<PurchaseOrderLineRequest> NormalizeOrderLines(
        IReadOnlyList<PurchaseOrderLineRequest> lines)
    {
        if (lines.Count == 0)
        {
            throw new ValidationAppException("lines", "Add at least one medicine to the order.");
        }

        if (lines.Any(x => x.OrderedQty <= 0))
        {
            throw new ValidationAppException("lines", "Every quantity must be greater than zero.");
        }

        if (lines.Any(x => x.UnitCost < 0))
        {
            throw new ValidationAppException("lines", "Unit costs cannot be negative.");
        }

        if (lines.Select(x => x.MedicineId).Distinct().Count() != lines.Count)
        {
            throw new ValidationAppException("lines", "Each medicine can only appear once.");
        }

        return lines.ToList();
    }

    private async Task EnsureMedicinesAsync(
        IEnumerable<Guid> medicineIds,
        CancellationToken cancellationToken)
    {
        var ids = medicineIds.Distinct().ToList();
        var active = (await medicineStore.ListByIdsAsync(ids, cancellationToken: cancellationToken)).Count;

        if (active != ids.Count)
        {
            throw new ValidationAppException(
                "lines",
                "One or more medicines no longer exist or are archived.");
        }
    }

    private Task<IReadOnlyDictionary<Guid, string>> UserNamesAsync(
        IEnumerable<Guid?> userIds,
        CancellationToken cancellationToken) =>
        staff.NamesAsync(
            userIds
                .Where(x => x is not null)
                .Select(x => x!.Value)
                .Distinct()
                .ToList(),
            cancellationToken);

    private static SupplierDto MapSupplier(Supplier supplier) => new()
    {
        Id = supplier.Id,
        Code = supplier.Code,
        Name = supplier.Name,
        ContactPerson = supplier.ContactPerson,
        Phone = supplier.Phone,
        Email = supplier.Email,
        Address = supplier.Address,
        Tin = supplier.Tin,
        Licence = supplier.Licence,
        Terms = supplier.Terms,
        CreditLimit = supplier.CreditLimit,
        CreditUsed = supplier.CreditUsed,
        PaymentMethod = supplier.PaymentMethod,
        BankAccount = supplier.BankAccount,
        Status = supplier.Status,
        LeadTimeDays = supplier.LeadTimeDays,
        OnTimeRate = supplier.OnTimeRate,
        Notes = supplier.Notes,
        IsArchived = supplier.IsArchived,
        CatalogCount = supplier.Catalog.Count,
        Catalog = supplier.Catalog
            .Select(entry => new SupplierCatalogItemDto
            {
                MedicineId = entry.MedicineId,
                Name = entry.Medicine?.Generic ?? string.Empty,
                Strength = entry.Medicine?.Strength ?? string.Empty
            })
            .ToList()
    };

    private void EnsureOrderVisible(PurchaseOrder order)
    {
        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) && currentUser.BranchId != order.BranchId)
        {
            throw new ForbiddenAppException("This purchase order belongs to another branch.");
        }
    }

    private static string? CreditWarningFor(PurchaseOrder order)
    {
        if (order.Supplier is not { CreditLimit: > 0 } supplier ||
            order.Status is not (PurchaseOrderStatuses.Draft or PurchaseOrderStatuses.Sent or PurchaseOrderStatuses.Partial))
        {
            return null;
        }

        var open = MoneyMath.Round(order.Lines.Sum(line => Math.Max(line.OrderedQty - line.ReceivedQty, 0) * line.UnitCost));
        return open > supplier.CreditAvailable
            ? $"Open value {open} exceeds the {supplier.CreditAvailable} credit available with {supplier.Name}."
            : null;
    }

    private static PurchaseOrderDto MapOrder(
        PurchaseOrder order,
        IReadOnlyDictionary<Guid, string> creators) => new()
    {
        Id = order.Id,
        Number = order.Number,
        SupplierId = order.SupplierId,
        SupplierName = order.Supplier?.Name ?? string.Empty,
        BranchId = order.BranchId,
        CreditWarning = CreditWarningFor(order),
        Status = order.Status,
        CreatedAt = order.CreatedAt,
        ExpectedAt = order.ExpectedAt,
        CreatedByName = creators.GetValueOrDefault(order.CreatedByUserId ?? Guid.Empty) ?? string.Empty,
        Note = order.Note,
        CancelledAt = order.CancelledAt,
        CancelReason = order.CancelReason,
        Lines = order.Lines
            .Select(line => new PurchaseOrderLineDto
            {
                Id = line.Id,
                MedicineId = line.MedicineId,
                MedicineName = line.Medicine?.Generic ?? string.Empty,
                Strength = line.Medicine?.Strength ?? string.Empty,
                OrderedQty = line.OrderedQty,
                ReceivedQty = line.ReceivedQty,
                UnitCost = line.UnitCost
            })
            .ToList()
    };

    private async Task<ReceiptContext> ContextAsync(
        IReadOnlyCollection<GoodsReceipt> receipts,
        CancellationToken cancellationToken)
    {
        var branchIds = receipts.Select(x => x.BranchId).Distinct().ToList();
        var userIds = receipts.Select(x => x.ReceivedByUserId).Distinct().ToList();

        var branches = await branchLookup.NamesAsync(branchIds, cancellationToken);
        var users = await UserNamesAsync(
            userIds.Select(id => (Guid?)id),
            cancellationToken);
        return new ReceiptContext(branches, users);
    }

    private static GoodsReceiptDto MapReceipt(GoodsReceipt receipt, ReceiptContext context) => new()
    {
        Id = receipt.Id,
        Number = receipt.Number,
        PurchaseOrderId = receipt.PurchaseOrderId,
        PurchaseOrderNumber = receipt.PurchaseOrder?.Number,
        SupplierId = receipt.SupplierId,
        SupplierName = receipt.Supplier?.Name ?? string.Empty,
        BranchId = receipt.BranchId,
        BranchName = context.Branches.GetValueOrDefault(receipt.BranchId) ?? string.Empty,
        ReceivedAt = receipt.ReceivedAt,
        ReceivedByName = context.Users.GetValueOrDefault(receipt.ReceivedByUserId) ?? string.Empty,
        Note = receipt.Note,
        Lines = receipt.Lines
            .Select(line => new GoodsReceiptLineDto
            {
                Id = line.Id,
                MedicineId = line.MedicineId,
                MedicineName = line.Medicine?.Generic ?? string.Empty,
                Strength = line.Medicine?.Strength ?? string.Empty,
                BatchNo = line.BatchNo,
                MfgDate = line.MfgDate,
                Expiry = line.Expiry,
                Quantity = line.Quantity,
                UnitCost = line.UnitCost,
                Shelf = line.Shelf
            })
            .ToList()
    };

    private static PurchaseReturnDto MapReturn(PurchaseReturn purchaseReturn) => new()
    {
        Id = purchaseReturn.Id,
        Number = purchaseReturn.Number,
        SupplierId = purchaseReturn.SupplierId,
        SupplierName = purchaseReturn.Supplier?.Name ?? string.Empty,
        MedicineId = purchaseReturn.MedicineId,
        MedicineName = purchaseReturn.Medicine?.Generic ?? string.Empty,
        BatchId = purchaseReturn.BatchId,
        BatchNo = purchaseReturn.BatchNo,
        Quantity = purchaseReturn.Quantity,
        UnitValue = purchaseReturn.UnitValue,
        Reason = purchaseReturn.Reason,
        Status = purchaseReturn.Status,
        CreditNote = purchaseReturn.CreditNote,
        Note = purchaseReturn.Note,
        CreatedAt = purchaseReturn.CreatedAt
    };

    private sealed record ReceiptContext(
        IReadOnlyDictionary<Guid, string> Branches,
        IReadOnlyDictionary<Guid, string> Users);
}
