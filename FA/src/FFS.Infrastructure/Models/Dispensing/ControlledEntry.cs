using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Dispensing;

public sealed class ControlledEntry : AuditableEntity
{
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public string Schedule { get; set; } = string.Empty;
    public string Direction { get; set; } = "Dispensed";
    public int Quantity { get; set; }
    public Guid PatientId { get; set; }
    public Patient Patient { get; set; } = null!;
    public Guid DoctorId { get; set; }
    public Doctor Doctor { get; set; } = null!;
    public string Pharmacist { get; set; } = string.Empty;
    public Guid PharmacistUserId { get; set; }
    public Guid PrescriptionId { get; set; }
    public string PrescriptionNumber { get; set; } = string.Empty;
    public Guid? DispenseId { get; set; }
    public Guid BranchId { get; set; }
    public DateTimeOffset LoggedAt { get; set; }
    public int BalanceAfter { get; set; }
    public string Note { get; set; } = string.Empty;
}
