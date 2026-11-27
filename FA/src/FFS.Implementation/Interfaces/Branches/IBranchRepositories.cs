using FFS.Infrastructure.Models.Branches;

namespace FFS.Implementation.Interfaces.Branches;

public interface IStockTransferRepository
{
    Task<(IReadOnlyList<StockTransfer> Items, int Total)> ListAsync(
        string? status,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<StockTransfer?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(StockTransfer transfer);

    void AddAllocation(StockTransferAllocation allocation);
}

public interface IRequisitionRepository
{
    Task<(IReadOnlyList<Requisition> Items, int Total)> ListAsync(
        string? status,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Requisition?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(Requisition requisition);
}
