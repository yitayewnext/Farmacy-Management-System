namespace FFS.Implementation.DTOs.Procurement;

public sealed class SupplierCatalogItemDto
{
    public Guid MedicineId { get; init; }
    public string Name { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
}

public sealed class SupplierDto
{
    public Guid Id { get; init; }
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string ContactPerson { get; init; } = string.Empty;
    public string Phone { get; init; } = string.Empty;
    public string Email { get; init; } = string.Empty;
    public string Address { get; init; } = string.Empty;
    public string Tin { get; init; } = string.Empty;
    public string Licence { get; init; } = string.Empty;
    public string Terms { get; init; } = string.Empty;
    public decimal CreditLimit { get; init; }
    public decimal CreditUsed { get; init; }
    public decimal CreditAvailable => CreditLimit - CreditUsed;
    public string PaymentMethod { get; init; } = string.Empty;
    public string BankAccount { get; init; } = string.Empty;
    public string Status { get; init; } = string.Empty;
    public int LeadTimeDays { get; init; }
    public decimal OnTimeRate { get; init; }
    public string Notes { get; init; } = string.Empty;
    public bool IsArchived { get; init; }
    public int CatalogCount { get; init; }
    public IReadOnlyList<SupplierCatalogItemDto> Catalog { get; init; } = [];
}

public sealed class SupplierRequest
{
    public string Name { get; set; } = string.Empty;
    public string ContactPerson { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string Tin { get; set; } = string.Empty;
    public string Licence { get; set; } = string.Empty;
    public string Terms { get; set; } = string.Empty;
    public decimal CreditLimit { get; set; }
    public string PaymentMethod { get; set; } = string.Empty;
    public string BankAccount { get; set; } = string.Empty;
    public string Status { get; set; } = "active";
    public int LeadTimeDays { get; set; }
    public string? Notes { get; set; }
    public IReadOnlyList<Guid> CatalogMedicineIds { get; set; } = [];
}

public sealed class SetSupplierStatusRequest
{
    public string Status { get; set; } = string.Empty;
}

public sealed class PurchaseOrderLineDto
{
    public Guid Id { get; init; }
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
    public int OrderedQty { get; init; }
    public int ReceivedQty { get; init; }
    public decimal UnitCost { get; init; }
    public decimal LineTotal => OrderedQty * UnitCost;
}

public sealed class PurchaseOrderDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid SupplierId { get; init; }
    public string SupplierName { get; init; } = string.Empty;
    public Guid BranchId { get; init; }

    /// <summary>Set while the order is open and its unreceived value exceeds the supplier's available credit.</summary>
    public string? CreditWarning { get; init; }
    public string Status { get; init; } = string.Empty;
    public DateTimeOffset CreatedAt { get; init; }
    public DateOnly ExpectedAt { get; init; }
    public string CreatedByName { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
    public DateTimeOffset? CancelledAt { get; init; }
    public string CancelReason { get; init; } = string.Empty;
    public IReadOnlyList<PurchaseOrderLineDto> Lines { get; init; } = [];
    public decimal Total => Lines.Sum(line => line.LineTotal);
}

public sealed class PurchaseOrderLineRequest
{
    public Guid MedicineId { get; set; }
    public int OrderedQty { get; set; }
    public decimal UnitCost { get; set; }
}

public sealed class CreatePurchaseOrderRequest
{
    public Guid SupplierId { get; set; }

    /// <summary>Defaults to the signed-in user's branch; only a Super Admin may order for another branch.</summary>
    public Guid? BranchId { get; set; }
    public DateOnly ExpectedAt { get; set; }
    public string? Note { get; set; }
    public IReadOnlyList<PurchaseOrderLineRequest> Lines { get; set; } = [];
}

public sealed class CancelPurchaseOrderRequest
{
    public string? Reason { get; set; }
}

public sealed class CancelPurchaseReturnRequest
{
    public string Reason { get; set; } = string.Empty;
}

public sealed class GoodsReceiptLineDto
{
    public Guid Id { get; init; }
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
    public string BatchNo { get; init; } = string.Empty;
    public DateOnly? MfgDate { get; init; }
    public DateOnly Expiry { get; init; }
    public int Quantity { get; init; }
    public decimal UnitCost { get; init; }
    public string Shelf { get; init; } = string.Empty;
}

public sealed class GoodsReceiptDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid? PurchaseOrderId { get; init; }
    public string? PurchaseOrderNumber { get; init; }
    public Guid SupplierId { get; init; }
    public string SupplierName { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public DateTimeOffset ReceivedAt { get; init; }
    public string ReceivedByName { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
    public IReadOnlyList<GoodsReceiptLineDto> Lines { get; init; } = [];
    public int TotalUnits => Lines.Sum(line => line.Quantity);
}

public sealed class GoodsReceiptLineRequest
{
    public Guid MedicineId { get; set; }
    public string BatchNo { get; set; } = string.Empty;
    public DateOnly? MfgDate { get; set; }
    public DateOnly Expiry { get; set; }
    public int Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public string Shelf { get; set; } = string.Empty;
}

public sealed class CreateGoodsReceiptRequest
{
    public Guid? PurchaseOrderId { get; set; }
    public Guid? SupplierId { get; set; }
    public Guid? BranchId { get; set; }
    public string? Note { get; set; }
    public IReadOnlyList<GoodsReceiptLineRequest> Lines { get; set; } = [];
}

public sealed class PurchaseReturnDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid SupplierId { get; init; }
    public string SupplierName { get; init; } = string.Empty;
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public Guid BatchId { get; init; }
    public string BatchNo { get; init; } = string.Empty;
    public int Quantity { get; init; }
    public decimal UnitValue { get; init; }
    public decimal TotalValue => Quantity * UnitValue;
    public string Reason { get; init; } = string.Empty;
    public string Status { get; init; } = string.Empty;
    public string CreditNote { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
    public DateTimeOffset CreatedAt { get; init; }
}

public sealed class CreatePurchaseReturnRequest
{
    public Guid SupplierId { get; set; }
    public Guid BatchId { get; set; }
    public int Quantity { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string? Note { get; set; }
}

public sealed class CreditPurchaseReturnRequest
{
    public string CreditNote { get; set; } = string.Empty;
}

public sealed class ProcurementKpiDto
{
    public int SupplierCount { get; init; }
    public int ActiveSupplierCount { get; init; }
    public int OpenPurchaseOrders { get; init; }
    public decimal OpenPurchaseValue { get; init; }
    public int ReceiptsThisMonth { get; init; }
    public decimal PurchaseValueThisMonth { get; init; }
    public int PendingReturns { get; init; }
    public decimal ReturnValue { get; init; }
}
