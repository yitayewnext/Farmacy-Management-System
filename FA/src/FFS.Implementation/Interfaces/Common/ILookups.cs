namespace FFS.Implementation.Interfaces.Common;

public interface IStaffLookup
{
    Task<IReadOnlyDictionary<Guid, string>> NamesAsync(
        IReadOnlyCollection<Guid> userIds,
        CancellationToken cancellationToken = default);
}

public interface ISupplierLookup
{
    Task<bool> ExistsAsync(Guid supplierId, CancellationToken cancellationToken = default);

    Task<IReadOnlyDictionary<Guid, string>> NamesAsync(
        IReadOnlyCollection<Guid> supplierIds,
        CancellationToken cancellationToken = default);
}

public interface IBranchLookup
{
    Task<IReadOnlyDictionary<Guid, string>> NamesAsync(
        IReadOnlyCollection<Guid> branchIds,
        CancellationToken cancellationToken = default);
}
