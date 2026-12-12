using FFS.Infrastructure.Models.Inventory;

namespace FFS.Implementation.Interfaces.Inventory;

public sealed record MedicineStockSnapshot(
    int OnHand,
    int Available,
    int BatchCount,
    DateOnly? EarliestExpiry);

public sealed record BatchStockRow(
    Guid MedicineId,
    int QuantityOnHand,
    decimal UnitCost,
    DateOnly Expiry,
    bool Quarantined);

public interface IMedicineRepository
{
    Task<IReadOnlyList<Medicine>> ListAsync(
        string? search,
        string? category,
        string? schedule,
        bool includeArchived,
        CancellationToken cancellationToken = default);

    Task<Medicine?> FindAsync(
        Guid id,
        bool includeArchived = false,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<Medicine?> FindBySkuAsync(string sku, CancellationToken cancellationToken = default);

    /// <summary>The active medicine a scanned or typed code belongs to. A barcode match wins over a SKU.</summary>
    Task<Medicine?> FindByCodeAsync(string code, CancellationToken cancellationToken = default);

    Task<bool> SkuExistsAsync(
        string sku,
        Guid? excludeMedicineId = null,
        CancellationToken cancellationToken = default);

    Task<bool> BarcodeExistsAsync(
        string barcode,
        Guid? excludeMedicineId = null,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Medicine>> ListByIdsAsync(
        IReadOnlyCollection<Guid> ids,
        bool includeArchived = false,
        CancellationToken cancellationToken = default);

    void Add(Medicine medicine);
}

public interface IBatchRepository
{
    Task<IReadOnlyList<Batch>> ListForMedicineAsync(
        Guid medicineId,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<(IReadOnlyList<Batch> Items, int Total)> ListPagedAsync(
        Guid? medicineId,
        Guid? branchId,
        bool expiringOnly,
        DateOnly horizon,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Batch?> FindAsync(
        Guid id,
        Guid medicineId,
        Guid branchId,
        bool tracking = true,
        CancellationToken cancellationToken = default);

    Task<Batch?> FindByIdAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<Batch?> FindByNumberAsync(
        Guid branchId,
        Guid medicineId,
        string batchNo,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Batch>> ListByIdsAsync(
        IReadOnlyCollection<Guid> ids,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<bool> ExistsAsync(
        Guid branchId,
        Guid medicineId,
        string batchNo,
        Guid? excludeBatchId = null,
        CancellationToken cancellationToken = default);

    Task<int> SumAvailableOnHandAsync(
        Guid medicineId,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyDictionary<Guid, MedicineStockSnapshot>> SnapshotsAsync(
        IReadOnlyCollection<Guid> medicineIds,
        Guid? branchId,
        DateOnly today,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<BatchStockRow>> StockRowsAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Batch>> ListByNumberAsync(
        string batchNo,
        Guid? branchId,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Batch>> ListAvailableAsync(
        Guid branchId,
        IReadOnlyCollection<Guid> medicineIds,
        DateOnly today,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Batch>> ListForBranchAsync(
        Guid branchId,
        IReadOnlyCollection<Guid> medicineIds,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<int> SumAvailableAsync(
        Guid branchId,
        Guid medicineId,
        DateOnly today,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyDictionary<Guid, int>> OnHandByMedicineAsync(
        Guid branchId,
        IReadOnlyCollection<Guid> medicineIds,
        CancellationToken cancellationToken = default);

    void Add(Batch batch);
}

public interface IStockAdjustmentRepository
{
    Task<(IReadOnlyList<StockAdjustment> Items, int Total)> ListPagedAsync(
        Guid? medicineId,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<StockAdjustment>> ListRecentAsync(
        Guid medicineId,
        Guid? branchId,
        int take,
        CancellationToken cancellationToken = default);

    void Add(StockAdjustment adjustment);
}
