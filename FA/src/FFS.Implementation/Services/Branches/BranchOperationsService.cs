using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Branches;
using FFS.Implementation.Interfaces.Common;
using FFS.Implementation.Interfaces.Core;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Branches;
using FFS.Infrastructure.Models.Branches;
using FFS.Infrastructure.Models.Inventory;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Branches;

public sealed class BranchOperationsService(
    IStockTransferRepository transferStore,
    IRequisitionRepository requisitionStore,
    IBatchRepository batchStore,
    IMedicineRepository medicineStore,
    IBranchRepository branchStore,
    IBranchLookup branchLookup,
    IStaffLookup staff,
    ICurrentUserService currentUser,
    IDocumentNumberGenerator numbers,
    IAuditWriter audit,
    IClock clock,
    IUnitOfWork unitOfWork) : IBranchOperationsService
{
    public async Task<PagedResult<TransferDto>> ListTransfersAsync(
        PageRequest page,
        string? status,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var (items, total) = await transferStore.ListAsync(
            status,
            scope,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);
        var transfers = items;

        var context = await ContextAsync(transfers, [], cancellationToken);
        return PagedResult<TransferDto>.From(
            transfers.Select(transfer => Map(transfer, context)).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<TransferDto> GetTransferAsync(Guid id, CancellationToken cancellationToken)
    {
        var transfer = await transferStore.FindAsync(id, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The transfer was not found.");

        EnsureCanView(transfer);
        var context = await ContextAsync([transfer], [], cancellationToken);
        return Map(transfer, context);
    }

    public async Task<TransferDto> CreateTransferAsync(
        CreateTransferRequest request,
        CancellationToken cancellationToken)
    {
        var lines = NormalizeLines(request.Lines);
        var fromBranchId = ServiceHelpers.ResolveBranch(currentUser, request.FromBranchId);

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) && currentUser.BranchId != fromBranchId)
        {
            throw new ForbiddenAppException("Transfers must be raised from your own branch.");
        }

        if (request.ToBranchId == fromBranchId)
        {
            throw new ValidationAppException(
                "toBranchId",
                "Choose two different locations for the transfer.");
        }

        var destination = await ServiceHelpers.LoadBranchAsync(branchStore, request.ToBranchId, cancellationToken);
        if (string.Equals(destination.State, BranchStates.Paused, StringComparison.OrdinalIgnoreCase))
        {
            throw new BusinessRuleAppException("The destination branch is paused and cannot receive stock.");
        }

        if (string.IsNullOrWhiteSpace(request.Carrier))
        {
            throw new ValidationAppException("carrier", "Choose how the stock will be transported.");
        }

        await EnsureAvailableAsync(fromBranchId, lines, cancellationToken);

        Requisition? requisition = null;
        if (request.RequisitionId is { } requisitionId)
        {
            requisition = await requisitionStore.FindAsync(
                requisitionId,
                tracking: true,
                cancellationToken)
                ?? throw new ValidationAppException("requisitionId", "The requisition was not found.");

            if (requisition.BranchId != request.ToBranchId)
            {
                throw new BusinessRuleAppException(
                    "The requisition belongs to a different branch than the destination.");
            }

            if (!string.Equals(requisition.Status, RequisitionStatuses.Approved, StringComparison.OrdinalIgnoreCase))
            {
                throw new BusinessRuleAppException("Only approved requisitions can be fulfilled with a transfer.");
            }
        }

        var transfer = new StockTransfer
        {
            Number = await numbers.NextAsync(DocumentDefaults.Transfer, cancellationToken),
            FromBranchId = fromBranchId,
            ToBranchId = request.ToBranchId,
            Status = TransferStatuses.Requested,
            RequestedByUserId = currentUser.RequireUserId(),
            Carrier = request.Carrier.Trim(),
            Note = request.Note?.Trim() ?? string.Empty,
            RequisitionId = requisition?.Id
        };

        foreach (var line in lines)
        {
            transfer.Lines.Add(new StockTransferLine
            {
                MedicineId = line.MedicineId,
                Quantity = line.Quantity
            });
        }

        transferStore.Add(transfer);

        if (requisition is not null)
        {
            requisition.FulfilledTransferId = transfer.Id;
        }

        audit.Write("Stock transfer raised", "StockTransfer", transfer.Id.ToString(),
            $"{transfer.Number}: {lines.Count} line(s) from the source branch to {destination.Name}.",
            AuditCategories.Pricing, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadMappedAsync(transfer.Id, cancellationToken);
    }

    public async Task<TransferDto> ApproveTransferAsync(Guid id, CancellationToken cancellationToken)
    {
        var transfer = await LoadTransferAsync(id, cancellationToken);
        EnsureStatus(transfer, TransferStatuses.Requested, "be approved");
        EnsureSourceBranch(transfer);

        transfer.Status = TransferStatuses.Approved;
        transfer.ApprovedByUserId = currentUser.RequireUserId();
        transfer.ApprovedAt = clock.UtcNow;

        audit.Write("Stock transfer approved", "StockTransfer", transfer.Id.ToString(),
            $"{transfer.Number} was approved for dispatch.",
            AuditCategories.Pricing, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadMappedAsync(id, cancellationToken);
    }

    public async Task<TransferDto> DispatchTransferAsync(Guid id, CancellationToken cancellationToken)
    {
        var transfer = await LoadTransferAsync(id, cancellationToken);
        EnsureStatus(transfer, TransferStatuses.Approved, "be dispatched");
        EnsureSourceBranch(transfer);

        var medicineIds = transfer.Lines.Select(x => x.MedicineId).Distinct().ToList();
        var batches = await batchStore.ListAvailableAsync(
            transfer.FromBranchId,
            medicineIds,
            clock.Today,
            cancellationToken);

        foreach (var line in transfer.Lines)
        {
            var remaining = line.Quantity;
            var candidates = batches
                .Where(x => x.MedicineId == line.MedicineId && x.QuantityOnHand > 0)
                .ToList();

            foreach (var batch in candidates)
            {
                if (remaining <= 0)
                {
                    break;
                }

                var take = Math.Min(batch.QuantityOnHand, remaining);
                batch.QuantityOnHand -= take;

                var allocation = new StockTransferAllocation
                {
                    BatchId = batch.Id,
                    BatchNo = batch.BatchNo,
                    Expiry = batch.Expiry,
                    Quantity = take
                };
                line.Allocations.Add(allocation);
                transferStore.AddAllocation(allocation);

                remaining -= take;
            }

            if (remaining > 0)
            {
                var name = line.Medicine is null
                    ? "the selected medicine"
                    : $"{line.Medicine.Generic} {line.Medicine.Strength}".Trim();
                throw new BusinessRuleAppException(
                    $"Only {line.Quantity - remaining} unit(s) of {name} are available to dispatch; {remaining} more are required.");
            }
        }

        transfer.Status = TransferStatuses.InTransit;
        transfer.DispatchedAt = clock.UtcNow;

        audit.Write("Stock transfer dispatched", "StockTransfer", transfer.Id.ToString(),
            $"{transfer.Number} left the source branch with {transfer.Lines.Sum(x => x.Quantity)} unit(s).",
            AuditCategories.Pricing, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadMappedAsync(id, cancellationToken);
    }

    public async Task<TransferDto> ReceiveTransferAsync(Guid id, CancellationToken cancellationToken)
    {
        var transfer = await LoadTransferAsync(id, cancellationToken);
        EnsureStatus(transfer, TransferStatuses.InTransit, "be received");

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) &&
            currentUser.BranchId != transfer.ToBranchId)
        {
            throw new ForbiddenAppException("Only the destination branch can receive this transfer.");
        }

        var medicineIds = transfer.Lines.Select(x => x.MedicineId).Distinct().ToList();
        var destinationBatches = (await batchStore.ListForBranchAsync(
            transfer.ToBranchId,
            medicineIds,
            tracking: true,
            cancellationToken)).ToList();

        foreach (var line in transfer.Lines)
        {
            foreach (var allocation in line.Allocations)
            {
                var existing = destinationBatches.FirstOrDefault(x =>
                    x.MedicineId == line.MedicineId &&
                    x.BatchNo == allocation.BatchNo &&
                    x.Expiry == allocation.Expiry &&
                    !x.Quarantined);

                if (existing is not null)
                {
                    existing.QuantityOnHand += allocation.Quantity;
                    existing.ReceivedQty += allocation.Quantity;
                    continue;
                }

                var batch = new Batch
                {
                    MedicineId = line.MedicineId,
                    BranchId = transfer.ToBranchId,
                    BatchNo = allocation.BatchNo,
                    Expiry = allocation.Expiry,
                    ReceivedQty = allocation.Quantity,
                    QuantityOnHand = allocation.Quantity,
                    UnitCost = allocation.Batch?.UnitCost ?? 0m,
                    Location = allocation.Batch?.Location ?? string.Empty,
                    ReceivedAt = clock.UtcNow,
                    Note = $"Received via {transfer.Number}"
                };

                batchStore.Add(batch);
                destinationBatches.Add(batch);
            }
        }

        transfer.Status = TransferStatuses.Received;
        transfer.ReceivedAt = clock.UtcNow;

        if (transfer.RequisitionId is { } requisitionId)
        {
            var requisition = await requisitionStore.FindAsync(
                requisitionId,
                tracking: true,
                cancellationToken);
            if (requisition is not null)
            {
                requisition.Status = RequisitionStatuses.Fulfilled;
                requisition.FulfilledTransferId = transfer.Id;
            }
        }

        audit.Write("Stock transfer received", "StockTransfer", transfer.Id.ToString(),
            $"{transfer.Number} was received with {transfer.Lines.Sum(x => x.Quantity)} unit(s).",
            AuditCategories.Pricing, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadMappedAsync(id, cancellationToken);
    }

    public async Task<TransferDto> DeclineTransferAsync(
        Guid id,
        DeclineTransferRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Reason))
        {
            throw new ValidationAppException("reason", "Give a reason for declining the transfer.");
        }

        var transfer = await LoadTransferAsync(id, cancellationToken);
        if (transfer.Status is not (TransferStatuses.Requested or TransferStatuses.Approved))
        {
            throw new BusinessRuleAppException("Only requested or approved transfers can be declined.");
        }

        EnsureCanView(transfer);

        transfer.Status = TransferStatuses.Declined;
        transfer.DeclinedReason = request.Reason.Trim();

        audit.Write("Stock transfer declined", "StockTransfer", transfer.Id.ToString(),
            $"{transfer.Number} was declined: {transfer.DeclinedReason}",
            AuditCategories.Pricing, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadMappedAsync(id, cancellationToken);
    }

    public async Task<PagedResult<RequisitionDto>> ListRequisitionsAsync(
        PageRequest page,
        string? status,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var (items, total) = await requisitionStore.ListAsync(
            status,
            scope,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);
        var requisitions = items;

        var context = await ContextAsync([], requisitions, cancellationToken);
        return PagedResult<RequisitionDto>.From(
            requisitions.Select(requisition => Map(requisition, context)).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<RequisitionDto> CreateRequisitionAsync(
        CreateRequisitionRequest request,
        CancellationToken cancellationToken)
    {
        if (!RequisitionUrgencies.IsValid(request.Urgency))
        {
            throw new ValidationAppException("urgency", "Choose Routine or Urgent.");
        }

        var lines = NormalizeLines(request.Lines);
        var branchId = ServiceHelpers.ResolveBranch(currentUser, request.BranchId);
        await ServiceHelpers.LoadBranchAsync(branchStore, branchId, cancellationToken);

        var requisition = new Requisition
        {
            Number = await numbers.NextAsync(DocumentDefaults.Requisition, cancellationToken),
            BranchId = branchId,
            Status = RequisitionStatuses.Pending,
            RequestedByUserId = currentUser.RequireUserId(),
            Urgency = RequisitionUrgencies.All.First(x =>
                string.Equals(x, request.Urgency, StringComparison.OrdinalIgnoreCase)),
            Note = request.Note?.Trim() ?? string.Empty
        };

        foreach (var line in lines)
        {
            requisition.Lines.Add(new RequisitionLine
            {
                MedicineId = line.MedicineId,
                Quantity = line.Quantity
            });
        }

        requisitionStore.Add(requisition);

        audit.Write("Requisition raised", "Requisition", requisition.Id.ToString(),
            $"{requisition.Number}: {lines.Count} line(s), {requisition.Urgency}.",
            AuditCategories.Pricing, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadMappedRequisitionAsync(requisition.Id, cancellationToken);
    }

    public async Task<RequisitionDto> ApproveRequisitionAsync(Guid id, CancellationToken cancellationToken)
    {
        var requisition = await LoadRequisitionAsync(id, cancellationToken);
        EnsurePendingRequisition(requisition);
        EnsureCanDecideRequisition(requisition);

        requisition.Status = RequisitionStatuses.Approved;
        requisition.DecidedByUserId = currentUser.RequireUserId();
        requisition.DecidedAt = clock.UtcNow;

        audit.Write("Requisition approved", "Requisition", requisition.Id.ToString(),
            $"{requisition.Number} was approved.",
            AuditCategories.Pricing, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadMappedRequisitionAsync(id, cancellationToken);
    }

    public async Task<RequisitionDto> RejectRequisitionAsync(
        Guid id,
        RequisitionDecisionRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Reason))
        {
            throw new ValidationAppException("reason", "Give a reason for rejecting the requisition.");
        }

        var requisition = await LoadRequisitionAsync(id, cancellationToken);
        EnsurePendingRequisition(requisition);
        EnsureCanDecideRequisition(requisition);

        requisition.Status = RequisitionStatuses.Rejected;
        requisition.DecidedByUserId = currentUser.RequireUserId();
        requisition.DecidedAt = clock.UtcNow;
        requisition.Reason = request.Reason.Trim();

        audit.Write("Requisition rejected", "Requisition", requisition.Id.ToString(),
            $"{requisition.Number} was rejected: {requisition.Reason}",
            AuditCategories.Pricing, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await LoadMappedRequisitionAsync(id, cancellationToken);
    }

    private async Task<StockTransfer> LoadTransferAsync(Guid id, CancellationToken cancellationToken) =>
        await transferStore.FindAsync(id, tracking: true, cancellationToken)
        ?? throw new AppNotFoundException("The transfer was not found.");

    private async Task<Requisition> LoadRequisitionAsync(Guid id, CancellationToken cancellationToken) =>
        await requisitionStore.FindAsync(id, tracking: true, cancellationToken)
        ?? throw new AppNotFoundException("The requisition was not found.");

    private async Task EnsureAvailableAsync(
        Guid branchId,
        IReadOnlyList<TransferLineRequest> lines,
        CancellationToken cancellationToken)
    {
        var medicineIds = lines.Select(x => x.MedicineId).ToList();
        var medicines = await medicineStore.ListByIdsAsync(medicineIds, cancellationToken: cancellationToken);

        foreach (var line in lines)
        {
            var medicine = medicines.FirstOrDefault(x => x.Id == line.MedicineId)
                ?? throw new ValidationAppException(
                    "lines",
                    "One of the medicines no longer exists or is archived.");

            var available = await batchStore.SumAvailableAsync(
                branchId,
                line.MedicineId,
                clock.Today,
                cancellationToken);

            if (available < line.Quantity)
            {
                throw new BusinessRuleAppException(
                    $"{medicine.Generic} {medicine.Strength} only has {available} unit(s) available at the source branch.".Trim());
            }
        }
    }

    private static List<TransferLineRequest> NormalizeLines(IReadOnlyList<TransferLineRequest> lines)
    {
        if (lines.Count == 0)
        {
            throw new ValidationAppException("lines", "Add at least one medicine to the request.");
        }

        if (lines.Any(x => x.Quantity <= 0))
        {
            throw new ValidationAppException("lines", "Every quantity must be greater than zero.");
        }

        if (lines.Select(x => x.MedicineId).Distinct().Count() != lines.Count)
        {
            throw new ValidationAppException("lines", "Each medicine can only appear once.");
        }

        return lines.ToList();
    }

    private void EnsureCanView(StockTransfer transfer)
    {
        if (currentUser.IsInRole(SystemRoles.SuperAdmin))
        {
            return;
        }

        if (currentUser.BranchId != transfer.FromBranchId &&
            currentUser.BranchId != transfer.ToBranchId)
        {
            throw new ForbiddenAppException("This transfer does not involve your branch.");
        }
    }

    private void EnsureSourceBranch(StockTransfer transfer)
    {
        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) &&
            currentUser.BranchId != transfer.FromBranchId)
        {
            throw new ForbiddenAppException("Only the source branch can perform this step.");
        }
    }

    private static void EnsureStatus(StockTransfer transfer, string expected, string action)
    {
        if (!string.Equals(transfer.Status, expected, StringComparison.OrdinalIgnoreCase))
        {
            throw new BusinessRuleAppException($"Only {expected.ToLowerInvariant()} transfers can {action}.");
        }
    }

    private static void EnsurePendingRequisition(Requisition requisition)
    {
        if (!string.Equals(requisition.Status, RequisitionStatuses.Pending, StringComparison.OrdinalIgnoreCase))
        {
            throw new BusinessRuleAppException("Only pending requisitions can be decided.");
        }
    }

    private void EnsureCanDecideRequisition(Requisition requisition)
    {
        if (currentUser.IsInRole(SystemRoles.SuperAdmin))
        {
            return;
        }

        if (currentUser.BranchId == requisition.BranchId)
        {
            throw new ForbiddenAppException(
                "Requisitions must be decided by head office, not the requesting branch.");
        }
    }

    private async Task<TransferDto> LoadMappedAsync(Guid id, CancellationToken cancellationToken)
    {
        var transfer = await LoadTransferAsync(id, cancellationToken);
        var context = await ContextAsync([transfer], [], cancellationToken);
        return Map(transfer, context);
    }

    private async Task<RequisitionDto> LoadMappedRequisitionAsync(Guid id, CancellationToken cancellationToken)
    {
        var requisition = await LoadRequisitionAsync(id, cancellationToken);
        var context = await ContextAsync([], [requisition], cancellationToken);
        return Map(requisition, context);
    }

    private async Task<MappingContext> ContextAsync(
        IReadOnlyCollection<StockTransfer> transfers,
        IReadOnlyCollection<Requisition> requisitions,
        CancellationToken cancellationToken)
    {
        var branchIds = transfers
            .SelectMany(x => new[] { x.FromBranchId, x.ToBranchId })
            .Concat(requisitions.Select(x => x.BranchId))
            .Distinct()
            .ToList();

        var userIds = transfers
            .SelectMany(x => new Guid?[] { x.RequestedByUserId, x.ApprovedByUserId })
            .Concat(requisitions.SelectMany(x => new Guid?[] { x.RequestedByUserId, x.DecidedByUserId }))
            .Where(x => x is not null)
            .Select(x => x!.Value)
            .Distinct()
            .ToList();

        var branches = branchIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await branchLookup.NamesAsync(branchIds, cancellationToken);

        var users = userIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await staff.NamesAsync(userIds, cancellationToken);

        return new MappingContext(branches, users);
    }

    private static TransferDto Map(StockTransfer transfer, MappingContext context) => new()
    {
        Id = transfer.Id,
        Number = transfer.Number,
        FromBranchId = transfer.FromBranchId,
        FromBranchName = context.Branches.GetValueOrDefault(transfer.FromBranchId) ?? string.Empty,
        ToBranchId = transfer.ToBranchId,
        ToBranchName = context.Branches.GetValueOrDefault(transfer.ToBranchId) ?? string.Empty,
        Status = transfer.Status,
        RequestedByName = context.Users.GetValueOrDefault(transfer.RequestedByUserId) ?? string.Empty,
        ApprovedByName = transfer.ApprovedByUserId is { } approver
            ? context.Users.GetValueOrDefault(approver)
            : null,
        Carrier = transfer.Carrier,
        Note = transfer.Note,
        CreatedAt = transfer.CreatedAt,
        ApprovedAt = transfer.ApprovedAt,
        DispatchedAt = transfer.DispatchedAt,
        ReceivedAt = transfer.ReceivedAt,
        DeclinedReason = transfer.DeclinedReason,
        RequisitionId = transfer.RequisitionId,
        Lines = transfer.Lines
            .Select(line => new TransferLineDto
            {
                MedicineId = line.MedicineId,
                MedicineName = line.Medicine?.Generic ?? string.Empty,
                Strength = line.Medicine?.Strength ?? string.Empty,
                Quantity = line.Quantity,
                Allocations = line.Allocations
                    .Select(allocation => new TransferAllocationDto
                    {
                        BatchId = allocation.BatchId,
                        BatchNo = allocation.BatchNo,
                        Expiry = allocation.Expiry,
                        Quantity = allocation.Quantity
                    })
                    .ToList()
            })
            .ToList(),
        TotalUnits = transfer.Lines.Sum(x => x.Quantity)
    };

    private static RequisitionDto Map(Requisition requisition, MappingContext context) => new()
    {
        Id = requisition.Id,
        Number = requisition.Number,
        BranchId = requisition.BranchId,
        BranchName = context.Branches.GetValueOrDefault(requisition.BranchId) ?? string.Empty,
        Status = requisition.Status,
        Urgency = requisition.Urgency,
        Note = requisition.Note,
        RequestedByName = context.Users.GetValueOrDefault(requisition.RequestedByUserId) ?? string.Empty,
        DecidedByName = requisition.DecidedByUserId is { } decider
            ? context.Users.GetValueOrDefault(decider)
            : null,
        CreatedAt = requisition.CreatedAt,
        DecidedAt = requisition.DecidedAt,
        Reason = requisition.Reason,
        FulfilledTransferId = requisition.FulfilledTransferId,
        Lines = requisition.Lines
            .Select(line => new RequisitionLineDto
            {
                MedicineId = line.MedicineId,
                MedicineName = line.Medicine?.Generic ?? string.Empty,
                Strength = line.Medicine?.Strength ?? string.Empty,
                Quantity = line.Quantity
            })
            .ToList()
    };

    private sealed record MappingContext(
        IReadOnlyDictionary<Guid, string> Branches,
        IReadOnlyDictionary<Guid, string> Users);
}
