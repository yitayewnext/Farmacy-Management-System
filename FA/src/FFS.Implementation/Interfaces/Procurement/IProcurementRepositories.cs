using FFS.Infrastructure.Models.Procurement;

namespace FFS.Implementation.Interfaces.Procurement;

public sealed record MonthlyReceiptRow(Guid Id, decimal Value);

public sealed record PendingReturnRow(int Quantity, decimal UnitValue);

public sealed record ProcurementKpiInputs(
    IReadOnlyList<string> SupplierStatuses,
    int OpenOrderCount,
    decimal OpenOrderValue,
    IReadOnlyList<MonthlyReceiptRow> MonthlyReceipts,
    IReadOnlyList<PendingReturnRow> PendingReturns);

public interface ISupplierRepository
{
    Task<IReadOnlyList<Supplier>> ListAsync(
        string? search,
        bool includeCatalog = false,
        CancellationToken cancellationToken = default);

    Task<(IReadOnlyList<Supplier> Items, int Total)> SearchAsync(
        string? search,
        string? status,
        int skip,
        int take,
        bool includeCatalog = false,
        bool archived = false,
        CancellationToken cancellationToken = default);

    Task<Supplier?> FindAsync(
        Guid id,
        bool includeCatalog = false,
        bool includeArchived = false,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(Supplier supplier);

    void AddCatalogEntry(SupplierCatalogEntry entry);

    void RemoveCatalogEntry(SupplierCatalogEntry entry);
}

public interface IPurchaseOrderRepository
{
    Task<(IReadOnlyList<PurchaseOrder> Items, int Total)> ListAsync(
        string? status,
        Guid? supplierId,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<PurchaseOrder?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<bool> AnyOpenForSupplierAsync(Guid supplierId, CancellationToken cancellationToken = default);

    void Add(PurchaseOrder order);
}

public interface IGoodsReceiptRepository
{
    Task<(IReadOnlyList<GoodsReceipt> Items, int Total)> ListAsync(
        Guid? supplierId,
        Guid? purchaseOrderId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<GoodsReceipt?> FindAsync(
        Guid id,
        CancellationToken cancellationToken = default);

    void Add(GoodsReceipt receipt);
}

public interface IPurchaseReturnRepository
{
    Task<(IReadOnlyList<PurchaseReturn> Items, int Total)> ListAsync(
        Guid? supplierId,
        string? status,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<PurchaseReturn?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(PurchaseReturn purchaseReturn);
}

public interface IProcurementQuery
{
    Task<ProcurementKpiInputs> KpiInputsAsync(
        DateTimeOffset monthStart,
        CancellationToken cancellationToken = default);
}
