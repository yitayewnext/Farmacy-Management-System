namespace FFS.Implementation.DTOs.Billing;

public sealed class PayerDto
{
    public Guid Id { get; init; }
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Type { get; init; } = string.Empty;
    public string ContactPerson { get; init; } = string.Empty;
    public string Phone { get; init; } = string.Empty;
    public string Email { get; init; } = string.Empty;
    public decimal DefaultCopay { get; init; }
    public int SettlementDays { get; init; }
    public string Notes { get; init; } = string.Empty;
}

public sealed class PayerRequest
{
    public string Name { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public string ContactPerson { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string? Email { get; set; }
    public decimal DefaultCopay { get; set; }
    public int SettlementDays { get; set; }
    public string? Notes { get; set; }
}

public sealed class PolicyDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid PayerId { get; init; }
    public string PayerName { get; init; } = string.Empty;
    public Guid CustomerId { get; init; }
    public string CustomerName { get; init; } = string.Empty;
    public string MemberId { get; init; } = string.Empty;
    public string Plan { get; init; } = string.Empty;
    public decimal Copay { get; init; }
    public decimal AnnualLimit { get; init; }
    public decimal UsedAmount { get; init; }
    public int UsagePercent { get; init; }
    public DateOnly ValidUntil { get; init; }
    public string Status { get; init; } = string.Empty;
    public DateTimeOffset? VerifiedAt { get; init; }
    public string Note { get; init; } = string.Empty;
}

public sealed class PolicyRequest
{
    public Guid CustomerId { get; set; }
    public Guid PayerId { get; set; }
    public string Plan { get; set; } = string.Empty;
    public string MemberId { get; set; } = string.Empty;
    public decimal Copay { get; set; }
    public decimal AnnualLimit { get; set; }
    public DateOnly ValidUntil { get; set; }
    public string? Note { get; set; }
}

public sealed class ClaimDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid InvoiceId { get; init; }
    public string InvoiceNumber { get; init; } = string.Empty;
    public Guid PayerId { get; init; }
    public string PayerName { get; init; } = string.Empty;
    public Guid? PolicyId { get; init; }
    public Guid? CustomerId { get; init; }
    public string CustomerName { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public decimal Claimed { get; init; }
    public decimal Approved { get; init; }
    public decimal Due { get; init; }
    public string Status { get; init; } = string.Empty;
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset? SubmittedAt { get; init; }
    public DateTimeOffset? SettledAt { get; init; }
    public string Note { get; init; } = string.Empty;
}

public sealed class ApproveClaimRequest
{
    public decimal Amount { get; set; }
}

public sealed class InvoiceLineDto
{
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
    public int Quantity { get; init; }
    public decimal UnitPrice { get; init; }
    public decimal LineTotal { get; init; }
}

public sealed class StockAllocationDto
{
    public Guid BatchId { get; init; }
    public string BatchNo { get; init; } = string.Empty;
    public Guid MedicineId { get; init; }
    public int Quantity { get; init; }
    public int ReturnedQuantity { get; init; }
    public bool Restored { get; init; }
}

public sealed class InvoiceDto
{
    public decimal Discount { get; init; }
    public string DiscountReason { get; init; } = string.Empty;
    public Guid? DispenseId { get; init; }
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public Guid? CustomerId { get; init; }
    public string CustomerName { get; init; } = string.Empty;
    public Guid? PayerId { get; init; }
    public string PayerName { get; init; } = string.Empty;
    public Guid? PolicyId { get; init; }
    public decimal Subtotal { get; init; }
    public decimal TaxRate { get; init; }
    public decimal Tax { get; init; }
    public decimal Coverage { get; init; }
    public decimal PatientDue { get; init; }
    public decimal Paid { get; init; }
    public decimal Balance { get; init; }
    public string Status { get; init; } = string.Empty;
    public bool OnAccount { get; init; }
    public DateOnly IssuedAt { get; init; }
    public DateOnly DueAt { get; init; }
    public string Note { get; init; } = string.Empty;
    public DateTimeOffset? VoidedAt { get; init; }
    public string VoidReason { get; init; } = string.Empty;
    public IReadOnlyList<InvoiceLineDto> Lines { get; init; } = [];
    public IReadOnlyList<StockAllocationDto> StockAllocations { get; init; } = [];
}

public sealed class InvoiceLineRequest
{
    public string? QuantityUnit { get; set; }
    public Guid MedicineId { get; set; }
    public int Quantity { get; set; }
}

public sealed class CreateInvoiceRequest
{
    public decimal Discount { get; set; }
    public string? DiscountReason { get; set; }
    public Guid? BranchId { get; set; }
    public Guid? CustomerId { get; set; }
    public string? WalkInName { get; set; }
    public Guid? PayerId { get; set; }
    public Guid? PolicyId { get; set; }
    public bool OnAccount { get; set; }
    public DateOnly? IssuedAt { get; set; }
    public string? Note { get; set; }
    public IReadOnlyList<InvoiceLineRequest> Lines { get; set; } = [];
}

public sealed class VoidInvoiceRequest
{
    public string? Reason { get; set; }
}

public sealed class PaymentAllocationDto
{
    public Guid InvoiceId { get; init; }
    public string InvoiceNumber { get; init; } = string.Empty;
    public decimal Amount { get; init; }
}

public sealed class PaymentDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public Guid? InvoiceId { get; init; }
    public string? InvoiceNumber { get; init; }
    public Guid? AccountId { get; init; }
    public string? AccountName { get; init; }
    public Guid? ClaimId { get; init; }
    public string? ClaimNumber { get; init; }
    public string PayerName { get; init; } = string.Empty;
    public decimal Amount { get; init; }
    public string Method { get; init; } = string.Empty;
    public DateTimeOffset ReceivedAt { get; init; }
    public string ReceivedByName { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
    public Guid? RefundOfPaymentId { get; init; }
    public DateTimeOffset? RefundedAt { get; init; }
    public string RefundReason { get; init; } = string.Empty;
    public IReadOnlyList<PaymentAllocationDto> Allocations { get; init; } = [];
}

public sealed class RefundPaymentRequest
{
    public string Reason { get; set; } = string.Empty;
}

public sealed class CreateInvoiceReturnRequest
{
    public Guid MedicineId { get; set; }
    public Guid BatchId { get; set; }
    public int Quantity { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Disposition { get; set; } = string.Empty;
    public string? Note { get; set; }
}

public sealed class InvoiceReturnDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid InvoiceId { get; init; }
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public Guid BatchId { get; init; }
    public string BatchNo { get; init; } = string.Empty;
    public int Quantity { get; init; }
    public decimal NetAmount { get; init; }
    public decimal Tax { get; init; }
    public decimal Refund { get; init; }
    public string Reason { get; init; } = string.Empty;
    public string Disposition { get; init; } = string.Empty;
    public string? RefundPaymentNumber { get; init; }
    public string RefundMethod { get; init; } = string.Empty;
    public DateTimeOffset LoggedAt { get; init; }
    public string Note { get; init; } = string.Empty;
}

public sealed class RecordPaymentRequest
{
    public decimal Amount { get; set; }
    public string Method { get; set; } = string.Empty;
    public string? Note { get; set; }
}

public sealed class CustomerAccountDto
{
    public Guid Id { get; init; }
    public string Code { get; init; } = string.Empty;
    public string Type { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Contact { get; init; } = string.Empty;
    public string Phone { get; init; } = string.Empty;
    public decimal CreditLimit { get; init; }
    public decimal Balance { get; init; }
    public decimal OpeningBalance { get; init; }
    public decimal AvailableCredit { get; init; }
    public string CreditState { get; init; } = "ok";
    public int TermsDays { get; init; }
    public Guid? PatientId { get; init; }
    public string Notes { get; init; } = string.Empty;
    public DateOnly OpenedAt { get; init; }
}

public sealed class CustomerAccountRequest
{
    public string Type { get; set; } = "Regular patient";
    public string Name { get; set; } = string.Empty;
    public string? Contact { get; set; }
    public string Phone { get; set; } = string.Empty;
    public decimal CreditLimit { get; set; }
    public int TermsDays { get; set; } = 14;
    public Guid? PatientId { get; set; }
    public string? Notes { get; set; }
}

public sealed class ChronicMedicationDto
{
    public Guid Id { get; init; }
    public Guid AccountId { get; init; }
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string Dose { get; init; } = string.Empty;
    public int RefillEveryDays { get; init; }
    public DateOnly NextRefill { get; init; }
    public DateOnly? LastRefilledAt { get; init; }
    public string State { get; init; } = "upcoming";
    public string Note { get; init; } = string.Empty;
}

public sealed class ChronicMedicationRequest
{
    public Guid MedicineId { get; set; }
    public string Dose { get; set; } = string.Empty;
    public int RefillEveryDays { get; set; }
    public DateOnly NextRefill { get; set; }
    public string? Note { get; set; }
}

public sealed class BillingKpiDto
{
    public decimal WeekBilled { get; init; }
    public decimal WeekCollected { get; init; }
    public decimal CustomerOutstanding { get; init; }
    public int OverdueInvoices { get; init; }
    public int OpenClaims { get; init; }
    public decimal InsuranceReceivable { get; init; }
    public decimal CreditExposure { get; init; }
    public int AccountsNearLimit { get; init; }
    public int RefillsDue { get; init; }
}
