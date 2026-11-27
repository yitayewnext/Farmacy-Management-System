namespace FFS.Implementation.Interfaces;

/// <summary>
/// Commits the work accumulated by the repositories that share the same scope.
/// Declared by the domain layer and implemented by the persistence adapter.
/// </summary>
public interface IUnitOfWork
{
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);

    Task<IUnitOfWorkTransaction> BeginTransactionAsync(
        CancellationToken cancellationToken = default);
}

public interface IUnitOfWorkTransaction : IAsyncDisposable
{
    Task CommitAsync(CancellationToken cancellationToken = default);
}
