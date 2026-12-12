using FFS.Implementation.DTOs.Dispensing;
using FFS.Implementation.DTOs.Inventory;

namespace FFS.Implementation.DTOs.Platform;

public interface IImportRequest<out T>
{
    IReadOnlyList<T> Rows { get; }
}

public sealed class MedicineImportRequest : IImportRequest<MedicineRequest>
{
    public IReadOnlyList<MedicineRequest> Rows { get; set; } = [];
}

public sealed class BatchImportRequest : IImportRequest<BatchImportRow>
{
    /// <summary>Where the stock is. Defaults to the caller's own branch.</summary>
    public Guid? BranchId { get; set; }
    public IReadOnlyList<BatchImportRow> Rows { get; set; } = [];
}

public sealed class BatchImportRow
{
    public string Sku { get; set; } = string.Empty;
    public string BatchNo { get; set; } = string.Empty;
    public DateOnly Expiry { get; set; }
    public int Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public string Location { get; set; } = string.Empty;
}

public sealed class PatientImportRequest : IImportRequest<PatientRequest>
{
    public IReadOnlyList<PatientRequest> Rows { get; set; } = [];
}

public sealed class ImportResultDto
{
    public int Imported { get; init; }
}
