namespace FFS.Implementation.DTOs.Inventory;

public sealed class MedicineDto
{
    public Guid Id { get; init; }
    public string Generic { get; init; } = string.Empty;
    public string Brand { get; init; } = string.Empty;
    public string Form { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
    public string Category { get; init; } = string.Empty;
    public string Schedule { get; init; } = string.Empty;
    public string ControlledSchedule { get; init; } = string.Empty;
    public string Sku { get; init; } = string.Empty;
    public string Barcode { get; init; } = string.Empty;
    public int ReorderMin { get; init; }
    public int ReorderMax { get; init; }
    public int UnitsPerPack { get; init; }
    public int PacksPerBox { get; init; }
    public decimal UnitPrice { get; init; }
    public decimal CostPrice { get; init; }
    public Guid? PreferredSupplierId { get; init; }
    public string? PreferredSupplierName { get; init; }
    public int LeadTimeDays { get; init; }
    public string Shelf { get; init; } = string.Empty;
    public string Storage { get; init; } = string.Empty;
    public int OnHand { get; init; }
    public int Available { get; init; }
    public int BatchCount { get; init; }
    public DateOnly? EarliestExpiry { get; init; }
    public string StockState { get; init; } = "out";
    public bool IsArchived { get; init; }
}

public sealed class MedicineDetailDto
{
    public MedicineDto Medicine { get; init; } = new();
    public IReadOnlyList<BatchDto> Batches { get; init; } = [];
    public IReadOnlyList<StockAdjustmentDto> RecentAdjustments { get; init; } = [];
}

public class MedicineRequest
{
    public string Generic { get; set; } = string.Empty;
    public string Brand { get; set; } = string.Empty;
    public string Form { get; set; } = string.Empty;
    public string Strength { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Schedule { get; set; } = "OTC";
    public string ControlledSchedule { get; set; } = string.Empty;
    public string Sku { get; set; } = string.Empty;
    public string Barcode { get; set; } = string.Empty;
    public int ReorderMin { get; set; }
    public int ReorderMax { get; set; }
    public int? UnitsPerPack { get; set; }
    public int? PacksPerBox { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal CostPrice { get; set; }
    public Guid? PreferredSupplierId { get; set; }
    public int LeadTimeDays { get; set; }
    public string Shelf { get; set; } = string.Empty;
    public string Storage { get; set; } = string.Empty;
}

public sealed class CreateMedicineRequest : MedicineRequest
{
    public OpeningBatchRequest? OpeningStock { get; set; }
}

public sealed class OpeningBatchRequest
{
    public Guid? BranchId { get; set; }
    public string BatchNo { get; set; } = string.Empty;
    public DateOnly Expiry { get; set; }
    public int Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public string Location { get; set; } = string.Empty;
}

public sealed class BatchDto
{
    public Guid Id { get; init; }
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public string BatchNo { get; init; } = string.Empty;
    public DateOnly Expiry { get; init; }
    public string ExpiryState { get; init; } = "healthy";
    public int ReceivedQty { get; init; }
    public int QuantityOnHand { get; init; }
    public decimal UnitCost { get; init; }
    public string Location { get; init; } = string.Empty;
    public DateTimeOffset ReceivedAt { get; init; }
    public bool Quarantined { get; init; }
    public Guid? SupplierId { get; init; }
    public string? SupplierName { get; init; }
}

public sealed class UpdateBatchRequest
{
    public DateOnly Expiry { get; set; }
    public decimal UnitCost { get; set; }
    public string Location { get; set; } = string.Empty;

    /// <summary>Why the batch record is being corrected; kept in the audit trail.</summary>
    public string Reason { get; set; } = string.Empty;
}

public sealed class CreateBatchRequest
{
    public string? QuantityUnit { get; set; }
    public Guid MedicineId { get; set; }
    public Guid? BranchId { get; set; }
    public string BatchNo { get; set; } = string.Empty;
    public DateOnly Expiry { get; set; }
    public int Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public string Location { get; set; } = string.Empty;
    public Guid? SupplierId { get; set; }
    public string? Note { get; set; }
}

public sealed record SetBatchQuarantineRequest(bool Quarantined);

public sealed class StockAdjustmentDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public Guid? BatchId { get; init; }
    public string BatchNo { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public string Reason { get; init; } = string.Empty;
    public int QuantityDelta { get; init; }
    public int QuantityBefore { get; init; }
    public int QuantityAfter { get; init; }
    public string Note { get; init; } = string.Empty;
    public DateTimeOffset LoggedAt { get; init; }
    public string LoggedByName { get; init; } = string.Empty;
}

public sealed class CreateAdjustmentRequest
{
    public Guid MedicineId { get; set; }
    public Guid? BatchId { get; set; }
    public Guid? BranchId { get; set; }
    public string Reason { get; set; } = string.Empty;
    public int QuantityDelta { get; set; }
    public string? Note { get; set; }
}

public sealed class InventoryKpiDto
{
    public int TotalSkus { get; init; }
    public int TotalUnits { get; init; }
    public decimal StockValue { get; init; }
    public int LowStockCount { get; init; }
    public int OutOfStockCount { get; init; }
    public int ExpiringSoonCount { get; init; }
    public int ExpiredBatchCount { get; init; }
    public int QuarantinedBatchCount { get; init; }
}

public sealed class ReorderSuggestionDto
{
    public Guid MedicineId { get; init; }
    public string Name { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
    public int Available { get; init; }
    public int ReorderMin { get; init; }
    public int ReorderMax { get; init; }
    public int SuggestedQty { get; init; }
    public decimal EstimatedCost { get; init; }
    public Guid? PreferredSupplierId { get; init; }
    public string? PreferredSupplierName { get; init; }
    public int LeadTimeDays { get; init; }
    public string StockState { get; init; } = "out";
}
