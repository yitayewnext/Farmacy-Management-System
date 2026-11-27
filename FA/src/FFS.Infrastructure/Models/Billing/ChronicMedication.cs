using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Billing;

public sealed class ChronicMedication : AuditableEntity
{
    public Guid AccountId { get; set; }
    public CustomerAccount Account { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public string Dose { get; set; } = string.Empty;
    public int RefillEveryDays { get; set; }
    public DateOnly NextRefill { get; set; }
    public DateOnly? LastRefilledAt { get; set; }
    public string Note { get; set; } = string.Empty;
}
