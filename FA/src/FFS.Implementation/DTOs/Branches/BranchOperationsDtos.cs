namespace FFS.Implementation.DTOs.Branches;

public sealed class TransferAllocationDto
{
    public Guid BatchId { get; init; }
    public string BatchNo { get; init; } = string.Empty;
    public DateOnly Expiry { get; init; }
    public int Quantity { get; init; }
}

public sealed class TransferLineDto
{
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
    public int Quantity { get; init; }
    public IReadOnlyList<TransferAllocationDto> Allocations { get; init; } = [];
}

public sealed class TransferDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid FromBranchId { get; init; }
    public string FromBranchName { get; init; } = string.Empty;
    public Guid ToBranchId { get; init; }
    public string ToBranchName { get; init; } = string.Empty;
    public string Status { get; init; } = string.Empty;
    public string RequestedByName { get; init; } = string.Empty;
    public string? ApprovedByName { get; init; }
    public string Carrier { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset? ApprovedAt { get; init; }
    public DateTimeOffset? DispatchedAt { get; init; }
    public DateTimeOffset? ReceivedAt { get; init; }
    public string DeclinedReason { get; init; } = string.Empty;
    public Guid? RequisitionId { get; init; }
    public IReadOnlyList<TransferLineDto> Lines { get; init; } = [];
    public int TotalUnits { get; init; }
}

public sealed class TransferLineRequest
{
    public Guid MedicineId { get; set; }
    public int Quantity { get; set; }
}

public sealed class CreateTransferRequest
{
    public Guid? FromBranchId { get; set; }
    public Guid ToBranchId { get; set; }
    public string Carrier { get; set; } = string.Empty;
    public string? Note { get; set; }
    public Guid? RequisitionId { get; set; }
    public IReadOnlyList<TransferLineRequest> Lines { get; set; } = [];
}

public sealed class DeclineTransferRequest
{
    public string Reason { get; set; } = string.Empty;
}

public sealed class RequisitionLineDto
{
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
    public int Quantity { get; init; }
}

public sealed class RequisitionDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public string Status { get; init; } = string.Empty;
    public string Urgency { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
    public string RequestedByName { get; init; } = string.Empty;
    public string? DecidedByName { get; init; }
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset? DecidedAt { get; init; }
    public string Reason { get; init; } = string.Empty;
    public Guid? FulfilledTransferId { get; init; }
    public IReadOnlyList<RequisitionLineDto> Lines { get; init; } = [];
}

public sealed class CreateRequisitionRequest
{
    public Guid? BranchId { get; set; }
    public string Urgency { get; set; } = "Routine";
    public string? Note { get; set; }
    public IReadOnlyList<TransferLineRequest> Lines { get; set; } = [];
}

public sealed class RequisitionDecisionRequest
{
    public string? Reason { get; set; }
}
