using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Branches;

public sealed class StockTransferLine : EntityBase
{
    public Guid TransferId { get; set; }
    public StockTransfer Transfer { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public int Quantity { get; set; }

    public ICollection<StockTransferAllocation> Allocations { get; set; } = [];
}
