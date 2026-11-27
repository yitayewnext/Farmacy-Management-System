using FFS.Infrastructure.Models.Inventory;

namespace FFS.Infrastructure.Models.Procurement;

public sealed class SupplierCatalogEntry : EntityBase
{
    public Guid SupplierId { get; set; }
    public Supplier Supplier { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
}
