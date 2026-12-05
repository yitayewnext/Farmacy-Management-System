using FFS.Shared.Exceptions;

namespace FFS.Infrastructure.Models.Inventory;

public static class InventoryQuantity
{
    public static int ToBase(Medicine medicine, int quantity, string? unit)
    {
        var factor = unit?.Trim().ToLowerInvariant() switch
        {
            null or "" or "unit" => 1L,
            "pack" when medicine.UnitsPerPack > 1 => medicine.UnitsPerPack,
            "box" when medicine.PacksPerBox > 1 => (long)medicine.UnitsPerPack * medicine.PacksPerBox,
            _ => throw new DomainValidationException("quantityUnit", "Choose an available packaging unit for this medicine.")
        };

        var result = quantity * factor;
        if (result is <= 0 or > int.MaxValue)
        {
            throw new DomainValidationException("quantity", "Enter a positive quantity within the stock limit.");
        }
        return (int)result;
    }
}
