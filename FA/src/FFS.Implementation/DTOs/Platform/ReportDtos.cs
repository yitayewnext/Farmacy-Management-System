namespace FFS.Implementation.DTOs.Platform;

/// <summary>
/// A report window: the last <see cref="Days"/> days up to today, or an explicit
/// <see cref="From"/>–<see cref="To"/> date range (both inclusive). The dates win when given.
/// </summary>
public sealed class ReportRange
{
    public int? Days { get; set; }
    public DateOnly? From { get; set; }
    public DateOnly? To { get; set; }
}

public sealed class MedicineRefDto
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
    public decimal UnitPrice { get; init; }
    public decimal CostPrice { get; init; }
    public int ReorderMin { get; init; }
    public int ReorderMax { get; init; }
    public int OnHand { get; init; }
    public string StockState { get; init; } = "out";
}

public class MoneyTotalsDto
{
    public decimal Revenue { get; init; }
    public decimal Cost { get; init; }
    public decimal Margin { get; init; }
    public decimal MarginPct { get; init; }
    public int Units { get; init; }
}

public sealed class DailySalesDto
{
    public DateOnly Date { get; init; }
    public decimal Revenue { get; init; }
    public int Units { get; init; }
}

public sealed class SalesSummaryDto
{
    public int Days { get; init; }
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public MoneyTotalsDto Totals { get; init; } = new();
    public int Invoices { get; init; }
    public int SalesLines { get; init; }
    public IReadOnlyList<DailySalesDto> Daily { get; init; } = [];
}

public sealed class MovementRowDto
{
    public MedicineRefDto Medicine { get; init; } = new();
    public int Units { get; init; }
    public decimal Velocity { get; init; }
    public decimal? DaysCover { get; init; }
    public decimal Capital { get; init; }
    public string Band { get; init; } = "dead";
}

public sealed class CategoryMarginRowDto : MoneyTotalsDto
{
    public string Category { get; init; } = string.Empty;
    public int Medicines { get; init; }
}

public sealed class SegmentMarginRowDto : MoneyTotalsDto
{
    public string Label { get; init; } = string.Empty;
    public string Detail { get; init; } = string.Empty;
}

public sealed class MedicineMarginRowDto : MoneyTotalsDto
{
    public MedicineRefDto Medicine { get; init; } = new();
}

public sealed class MarginReportDto
{
    public int Days { get; init; }
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public MoneyTotalsDto Totals { get; init; } = new();
    public IReadOnlyList<CategoryMarginRowDto> Categories { get; init; } = [];
    public IReadOnlyList<SegmentMarginRowDto> Segments { get; init; } = [];
}

public sealed class ExpiryWriteOffDto
{
    public Guid Id { get; init; }
    public Guid MedicineId { get; init; }
    public MedicineRefDto? Medicine { get; init; }
    public string BatchNo { get; init; } = string.Empty;
    public int Qty { get; init; }
    public decimal Value { get; init; }
    public DateTimeOffset LoggedAt { get; init; }
    public string User { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
}

public sealed class ExpiryCategoryRowDto
{
    public string Category { get; init; } = string.Empty;
    public decimal WriteOffValue { get; init; }
    public int WriteOffUnits { get; init; }
    public decimal AtRiskValue { get; init; }
    public int AtRiskUnits { get; init; }
}

public sealed class BatchValueDto
{
    public Guid BatchId { get; init; }
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string BatchNo { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public DateOnly Expiry { get; init; }
    public int Qty { get; init; }
    public decimal Value { get; init; }
    public bool Quarantined { get; init; }
}

public sealed class ExpiryReportDto
{
    public int? Days { get; init; }
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public int AtRiskDays { get; init; }
    public decimal WriteOffValue { get; init; }
    public decimal AtRiskValue { get; init; }
    public decimal ExpiredValue { get; init; }
    public IReadOnlyList<ExpiryWriteOffDto> WriteOffs { get; init; } = [];
    public IReadOnlyList<ExpiryCategoryRowDto> ByCategory { get; init; } = [];
    public IReadOnlyList<BatchValueDto> AtRiskBatches { get; init; } = [];
    public IReadOnlyList<BatchValueDto> ExpiredBatches { get; init; } = [];
}

public sealed class PatientRefDto
{
    public Guid Id { get; init; }
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Phone { get; init; } = string.Empty;
}

public sealed class ControlledRowDto
{
    public Guid Id { get; init; }
    public Guid MedicineId { get; init; }
    public MedicineRefDto? Medicine { get; init; }
    public string Schedule { get; init; } = string.Empty;
    public string Direction { get; init; } = string.Empty;
    public int Quantity { get; init; }
    public Guid PatientId { get; init; }
    public PatientRefDto? Patient { get; init; }
    public Guid DoctorId { get; init; }
    public string DoctorName { get; init; } = string.Empty;
    public string Pharmacist { get; init; } = string.Empty;
    public Guid PrescriptionId { get; init; }
    public string PrescriptionNumber { get; init; } = string.Empty;
    public Guid? DispenseId { get; init; }
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public DateTimeOffset LoggedAt { get; init; }
    public int BalanceAfter { get; init; }
    public string Note { get; init; } = string.Empty;
}

public sealed class ControlledSummaryDto
{
    public int Entries { get; init; }
    public int DispensedUnits { get; init; }
    public int ReturnedUnits { get; init; }
    public int ScheduleTwo { get; init; }
}

public sealed class ControlledReportDto
{
    public int? Days { get; init; }
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public ControlledSummaryDto Summary { get; init; } = new();
    public IReadOnlyList<ControlledRowDto> Rows { get; init; } = [];
}

public sealed class BatchMatchDto
{
    public string BatchNo { get; init; } = string.Empty;
    public MedicineRefDto? Medicine { get; init; }
    public int Units { get; init; }
    public IReadOnlyList<string> Locations { get; init; } = [];
    public int SoldUnits { get; init; }
    public bool Expired { get; init; }
    public bool Quarantined { get; init; }
}

public sealed class RecallBatchDto
{
    public Guid Id { get; init; }
    public Guid MedicineId { get; init; }
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public string BatchNo { get; init; } = string.Empty;
    public DateOnly Expiry { get; init; }
    public int QuantityOnHand { get; init; }
    public string Location { get; init; } = string.Empty;
    public bool Quarantined { get; init; }
}

public sealed class RecallCustomerDto
{
    public PatientRefDto? Patient { get; init; }
    public DateTimeOffset DispensedAt { get; init; }
    public string DispenseNo { get; init; } = string.Empty;
    public string Pharmacist { get; init; } = string.Empty;
    public int Qty { get; init; }
}

public sealed class RecallReturnDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public PatientRefDto? Patient { get; init; }
    public int Qty { get; init; }
    public string Reason { get; init; } = string.Empty;
    public string Disposition { get; init; } = string.Empty;
    public DateTimeOffset LoggedAt { get; init; }
}

public sealed class RecallResultDto
{
    public string BatchNo { get; init; } = string.Empty;
    public MedicineRefDto? Medicine { get; init; }
    public IReadOnlyList<RecallBatchDto> Batches { get; init; } = [];
    public int ShelfUnits { get; init; }
    public int DispensedUnits { get; init; }
    public int ReturnedUnits { get; init; }
    public int ExposureUnits { get; init; }
    public IReadOnlyList<RecallCustomerDto> Customers { get; init; } = [];
    public IReadOnlyList<RecallReturnDto> Returns { get; init; } = [];
}

public sealed class QuarantineResultDto
{
    public string BatchNo { get; init; } = string.Empty;
    public int Batches { get; init; }
    public string Message { get; init; } = string.Empty;
}

/// <summary>One invoiced sale of a medicine, newest first in the medicine sales listing.</summary>
public sealed class MedicineSaleDto
{
    public DateOnly Date { get; init; }
    public string InvoiceNumber { get; init; } = string.Empty;
    public int Quantity { get; init; }
    public decimal UnitPrice { get; init; }
    public decimal LineTotal { get; init; }
}

public sealed class ReportExportDto
{
    public string FileName { get; init; } = string.Empty;
    public string ContentType { get; init; } = "text/csv";
    public string Content { get; init; } = string.Empty;
    public int Rows { get; init; }
}
