using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Branches;

public sealed class RequisitionLine : EntityBase
{
    public Guid RequisitionId { get; set; }
    public Requisition Requisition { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public int Quantity { get; set; }
}
