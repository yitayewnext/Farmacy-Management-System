namespace FFS.Implementation.DTOs.Finance;

public sealed class ExpenseDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public DateOnly Date { get; init; }
    public string Category { get; init; } = string.Empty;
    public string Vendor { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public decimal Amount { get; init; }
    public string Method { get; init; } = string.Empty;
    public string Reference { get; init; } = string.Empty;
    public string RecordedByName { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
}

public sealed class ExpenseRequest
{
    public Guid? BranchId { get; set; }
    public DateOnly? Date { get; set; }
    public string Category { get; set; } = string.Empty;
    public string Vendor { get; set; } = string.Empty;
    public string? Description { get; set; }
    public decimal Amount { get; set; }
    public string Method { get; set; } = string.Empty;
    public string? Reference { get; set; }
    public string? Note { get; set; }
}

public sealed class SupplierPaymentDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid SupplierId { get; init; }
    public string SupplierName { get; init; } = string.Empty;
    public decimal Amount { get; init; }
    public string Method { get; init; } = string.Empty;
    public DateOnly PaidAt { get; init; }
    public string Reference { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
    public string RecordedByName { get; init; } = string.Empty;
}

public sealed class SupplierPaymentRequest
{
    public decimal Amount { get; set; }
    public string Method { get; set; } = string.Empty;
    public string? Reference { get; set; }
    public string? Note { get; set; }
}

public sealed class PayableReceiptDto
{
    public Guid ReceiptId { get; init; }
    public string Number { get; init; } = string.Empty;
    public DateTimeOffset ReceivedAt { get; init; }
    public decimal Amount { get; init; }
    public decimal Settled { get; init; }
    public decimal Outstanding { get; init; }
    public DateOnly DueAt { get; init; }
    public int OverdueDays { get; init; }
}

public sealed class SupplierLedgerDto
{
    public Guid SupplierId { get; init; }
    public string SupplierCode { get; init; } = string.Empty;
    public string SupplierName { get; init; } = string.Empty;
    public string Terms { get; init; } = string.Empty;
    public decimal Received { get; init; }
    public decimal Credits { get; init; }
    public decimal Paid { get; init; }
    public decimal Balance { get; init; }
    public decimal OverdueAmount { get; init; }
    public decimal DueSoonAmount { get; init; }
    public DateOnly? NextDueAt { get; init; }
    public int OpenReceipts { get; init; }
    public IReadOnlyList<PayableReceiptDto> Receipts { get; init; } = [];
}

public sealed class DayCloseSnapshotDto
{
    public int InvoiceCount { get; init; }
    public decimal SalesTotal { get; init; }
    public decimal CollectedTotal { get; init; }
    public decimal CollectedCash { get; init; }
    public decimal CollectedCard { get; init; }
    public decimal CollectedMobile { get; init; }
    public decimal CollectedBank { get; init; }
    public decimal CollectedInsurance { get; init; }
    public int RefundCount { get; init; }
    public decimal RefundsTotal { get; init; }
    public decimal RefundsCash { get; init; }
    public int ClaimsCount { get; init; }
    public decimal ClaimsClaimed { get; init; }
    public decimal ClaimsApproved { get; init; }
    public int ExpenseCount { get; init; }
    public decimal ExpensesTotal { get; init; }
    public decimal ExpensesCash { get; init; }
    public int SupplierPaymentCount { get; init; }
    public decimal SupplierPaymentsTotal { get; init; }
    public int ShiftCount { get; init; }
    public int OpenShiftCount { get; init; }
    public decimal DrawerOpening { get; init; }
    public decimal DrawerCashSales { get; init; }
    public decimal DrawerCardSales { get; init; }
    public decimal DrawerMobileSales { get; init; }
    public decimal DrawerPayouts { get; init; }
    public decimal DrawerExpected { get; init; }
    public decimal DrawerCounted { get; init; }
    public decimal DrawerVariance { get; init; }
    public decimal NetCash { get; init; }
}

public sealed class DayCloseDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public DateOnly BusinessDate { get; init; }
    public DateTimeOffset ClosedAt { get; init; }
    public string ClosedByName { get; init; } = string.Empty;
    public DayCloseSnapshotDto Snapshot { get; init; } = new();
    public string Notes { get; init; } = string.Empty;
    public DateTimeOffset? ReopenedAt { get; init; }
    public string ReopenedByName { get; init; } = string.Empty;
    public string ReopenReason { get; init; } = string.Empty;
}

public sealed class CloseDayRequest
{
    /// <summary>Defaults to the signed-in user's branch; only a Super Admin may close another branch.</summary>
    public Guid? BranchId { get; set; }
    public DateOnly? BusinessDate { get; set; }
    public decimal CountedCash { get; set; }
    public string? Notes { get; set; }
}

public sealed class ReopenDayRequest
{
    public string Reason { get; set; } = string.Empty;
}
