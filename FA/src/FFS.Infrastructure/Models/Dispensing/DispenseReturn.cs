using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Dispensing;

public sealed class DispenseReturn : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid PatientId { get; set; }
    public Patient Patient { get; set; } = null!;
    public Guid BranchId { get; set; }
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public Guid BatchId { get; set; }
    public Batch Batch { get; set; } = null!;
    public string BatchNo { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal TaxRate { get; set; }
    public decimal Tax { get; set; }
    public decimal Refund { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Disposition { get; set; } = string.Empty;
    public string RefundMethod { get; set; } = string.Empty;
    public bool Controlled { get; set; }
    public DateTimeOffset LoggedAt { get; set; }
    public Guid LoggedByUserId { get; set; }
    public string Note { get; set; } = string.Empty;
}
