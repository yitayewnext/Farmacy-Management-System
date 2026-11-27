using FFS.Infrastructure.Models.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public sealed record AuditFilter(
    DateOnly? From,
    DateOnly? To,
    string? Category,
    string? Severity,
    string? Search,
    Guid? BranchId);

public interface IAuditEntryRepository
{
    void Add(AuditEntry entry);

    Task<(IReadOnlyList<AuditEntry> Items, int Total)> ListAsync(
        AuditFilter filter,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<AuditEntry>> ListAllAsync(
        AuditFilter filter,
        CancellationToken cancellationToken = default);
}

public interface IStoredFileRepository
{
    Task<StoredFile?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<(IReadOnlyList<StoredFile> Items, int Total)> ListAsync(
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    void Add(StoredFile file);

    void Remove(StoredFile file);
}
