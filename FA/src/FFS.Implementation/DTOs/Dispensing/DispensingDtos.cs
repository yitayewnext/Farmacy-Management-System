namespace FFS.Implementation.DTOs.Dispensing;

public sealed class DoctorDto
{
    public Guid Id { get; init; }
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Specialty { get; init; } = string.Empty;
    public string Licence { get; init; } = string.Empty;
    public string Clinic { get; init; } = string.Empty;
    public string Phone { get; init; } = string.Empty;
}

public sealed class DoctorRequest
{
    public string Name { get; set; } = string.Empty;
    public string Specialty { get; set; } = string.Empty;
    public string Licence { get; set; } = string.Empty;
    public string Clinic { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
}

public sealed class PatientDto
{
    public Guid Id { get; init; }
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public int Age { get; init; }
    public string Sex { get; init; } = string.Empty;
    public string Phone { get; init; } = string.Empty;
    public string Notes { get; init; } = string.Empty;
    public IReadOnlyList<string> Allergies { get; init; } = [];
    public IReadOnlyList<string> Conditions { get; init; } = [];
}

public sealed class PatientRequest
{
    public string Name { get; set; } = string.Empty;
    public int Age { get; set; }
    public string Sex { get; set; } = "Female";
    public string Phone { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public IReadOnlyList<string> Allergies { get; set; } = [];
    public IReadOnlyList<string> Conditions { get; set; } = [];
}

public sealed class PrescriptionLineDto
{
    public Guid Id { get; init; }
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
    public int Quantity { get; init; }
    public int DispensedQty { get; init; }
    public int Remaining => Math.Max(0, Quantity - DispensedQty);
    public string Instruction { get; init; } = string.Empty;
}

public sealed class PrescriptionDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid PatientId { get; init; }
    public string PatientName { get; init; } = string.Empty;
    public Guid DoctorId { get; init; }
    public string DoctorName { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public DateOnly IssuedAt { get; init; }
    public string? UploadedFile { get; init; }
    public Guid? AttachmentId { get; init; }
    public string Status { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
    public string? VerifiedByName { get; init; }
    public DateTimeOffset? VerifiedAt { get; init; }
    public IReadOnlyList<PrescriptionLineDto> Lines { get; init; } = [];
}

public sealed class PrescriptionLineRequest
{
    public Guid MedicineId { get; set; }
    public int Quantity { get; set; }
    public string? Instruction { get; set; }
}

public sealed class CreatePrescriptionRequest
{
    public Guid PatientId { get; set; }
    public Guid DoctorId { get; set; }
    public DateOnly IssuedAt { get; set; }
    public string? UploadedFile { get; set; }
    public Guid? AttachmentId { get; set; }
    public string? Note { get; set; }
    public IReadOnlyList<PrescriptionLineRequest> Lines { get; set; } = [];
}

public sealed class DispenseLineDto
{
    public Guid Id { get; init; }
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
    public Guid BatchId { get; init; }
    public string BatchNo { get; init; } = string.Empty;
    public int Quantity { get; init; }
    public decimal UnitPrice { get; init; }
    public decimal LineTotal { get; init; }
}

public sealed class DispenseDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public string ReceiptNumber { get; init; } = string.Empty;
    public Guid? InvoiceId { get; init; }
    public string? InvoiceNumber { get; init; }
    public Guid PrescriptionId { get; init; }
    public string PrescriptionNumber { get; init; } = string.Empty;
    public Guid PatientId { get; init; }
    public string PatientName { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public string Pharmacist { get; init; } = string.Empty;
    public DateTimeOffset DispensedAt { get; init; }
    public decimal Subtotal { get; init; }
    public decimal TaxRate { get; init; }
    public decimal Tax { get; init; }
    public decimal Total { get; init; }
    public string Note { get; init; } = string.Empty;
    public IReadOnlyList<DispenseLineDto> Lines { get; init; } = [];
}

public sealed class CreateDispenseRequest
{
    public Guid PrescriptionId { get; set; }
    public Guid? BranchId { get; set; }
    public string? Note { get; set; }
    public IReadOnlyList<PrescriptionLineRequest> Lines { get; set; } = [];
}

public sealed class InteractionWarningDto
{
    public string Level { get; init; } = "warning";
    public string Title { get; init; } = string.Empty;
    public string Detail { get; init; } = string.Empty;
}

public sealed class ReturnableItemDto
{
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string Strength { get; init; } = string.Empty;
    public Guid BatchId { get; init; }
    public string BatchNo { get; init; } = string.Empty;
    public decimal UnitPrice { get; init; }
    public decimal TaxRate { get; init; }
    public int Dispensed { get; init; }
    public int Returned { get; init; }
    public int Available { get; init; }
}

public sealed class CreateDispenseReturnRequest
{
    public Guid PatientId { get; set; }
    public Guid MedicineId { get; set; }
    public Guid BatchId { get; set; }
    public int Quantity { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Disposition { get; set; } = string.Empty;
    public string RefundMethod { get; set; } = string.Empty;
    public string? Note { get; set; }
}

public sealed class DispenseReturnDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid PatientId { get; init; }
    public string PatientName { get; init; } = string.Empty;
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public Guid BatchId { get; init; }
    public string BatchNo { get; init; } = string.Empty;
    public int Quantity { get; init; }
    public decimal UnitPrice { get; init; }
    public decimal TaxRate { get; init; }
    public decimal Tax { get; init; }
    public decimal Refund { get; init; }
    public string Reason { get; init; } = string.Empty;
    public string Disposition { get; init; } = string.Empty;
    public string RefundMethod { get; init; } = string.Empty;
    public bool Controlled { get; init; }
    public DateTimeOffset LoggedAt { get; init; }
    public string LoggedByName { get; init; } = string.Empty;
    public string Note { get; init; } = string.Empty;
}

public sealed class ControlledEntryDto
{
    public Guid Id { get; init; }
    public Guid MedicineId { get; init; }
    public string MedicineName { get; init; } = string.Empty;
    public string Schedule { get; init; } = string.Empty;
    public string Direction { get; init; } = string.Empty;
    public int Quantity { get; init; }
    public Guid PatientId { get; init; }
    public string PatientName { get; init; } = string.Empty;
    public Guid DoctorId { get; init; }
    public string DoctorName { get; init; } = string.Empty;
    public string Pharmacist { get; init; } = string.Empty;
    public Guid PrescriptionId { get; init; }
    public string PrescriptionNumber { get; init; } = string.Empty;
    public Guid? DispenseId { get; init; }
    public Guid BranchId { get; init; }
    public DateTimeOffset LoggedAt { get; init; }
    public int BalanceAfter { get; init; }
    public string Note { get; init; } = string.Empty;
}

public sealed class DispensingKpiDto
{
    public int PendingPrescriptions { get; init; }

    /// <summary>Of <see cref="PendingPrescriptions"/>, those already partly dispensed.</summary>
    public int PartialPrescriptions { get; init; }
    public int DispensedToday { get; init; }
    public decimal RevenueToday { get; init; }
    public int ControlledToday { get; init; }
    public int ReturnsToday { get; init; }
    public decimal RefundToday { get; init; }
}
