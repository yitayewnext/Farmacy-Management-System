using FFS.Infrastructure.Models.Billing;

namespace FFS.Infrastructure.Models.Dispensing;

public sealed class Dispense : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public string ReceiptNumber { get; set; } = string.Empty;
    public Guid PrescriptionId { get; set; }
    public Prescription Prescription { get; set; } = null!;
    public Guid PatientId { get; set; }
    public Patient Patient { get; set; } = null!;
    public Guid BranchId { get; set; }
    public string Pharmacist { get; set; } = string.Empty;
    public Guid PharmacistUserId { get; set; }
    public DateTimeOffset DispensedAt { get; set; }
    public decimal Subtotal { get; set; }
    public decimal TaxRate { get; set; }
    public decimal Tax { get; set; }
    public decimal Total { get; set; }
    public string Note { get; set; } = string.Empty;

    public Invoice? Invoice { get; set; }

    public ICollection<DispenseLine> Lines { get; set; } = [];
}
