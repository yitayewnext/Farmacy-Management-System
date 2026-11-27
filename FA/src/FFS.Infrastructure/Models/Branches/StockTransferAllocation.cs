using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Branches;

public sealed class StockTransferAllocation : EntityBase
{
    public Guid LineId { get; set; }
    public StockTransferLine Line { get; set; } = null!;
    public Guid BatchId { get; set; }
    public Batch Batch { get; set; } = null!;
    public string BatchNo { get; set; } = string.Empty;
    public DateOnly Expiry { get; set; }
    public int Quantity { get; set; }
}
