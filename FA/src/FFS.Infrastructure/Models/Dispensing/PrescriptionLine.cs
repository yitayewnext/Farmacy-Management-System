using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Dispensing;

public sealed class PrescriptionLine : EntityBase
{
    public Guid PrescriptionId { get; set; }
    public Prescription Prescription { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public int Quantity { get; set; }
    public int DispensedQty { get; set; }
    public string Instruction { get; set; } = string.Empty;
}
