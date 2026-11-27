using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Dispensing;

public sealed class DispenseLine : EntityBase
{
    public Guid DispenseId { get; set; }
    public Dispense Dispense { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public Guid BatchId { get; set; }
    public Batch Batch { get; set; } = null!;
    public string BatchNo { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal LineTotal { get; set; }
}
