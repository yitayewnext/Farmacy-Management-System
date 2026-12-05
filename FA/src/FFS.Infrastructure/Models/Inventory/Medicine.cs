namespace FFS.Infrastructure.Models.Inventory;

public sealed class Medicine : AuditableEntity
{
    public string Generic { get; set; } = string.Empty;
    public string Brand { get; set; } = string.Empty;
    public string Form { get; set; } = string.Empty;
    public string Strength { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Schedule { get; set; } = "OTC";
    public string ControlledSchedule { get; set; } = string.Empty;
    public string Sku { get; set; } = string.Empty;
    public string Barcode { get; set; } = string.Empty;
    public int ReorderMin { get; set; }
    public int ReorderMax { get; set; }
    public int UnitsPerPack { get; set; } = 1;
    public int PacksPerBox { get; set; } = 1;
    public decimal UnitPrice { get; set; }
    public decimal CostPrice { get; set; }
    public Guid? PreferredSupplierId { get; set; }
    public int LeadTimeDays { get; set; }
    public string Shelf { get; set; } = string.Empty;
    public string Storage { get; set; } = string.Empty;
    public bool IsArchived { get; set; }

    public ICollection<Batch> Batches { get; set; } = [];
    public ICollection<StockAdjustment> Adjustments { get; set; } = [];
}
