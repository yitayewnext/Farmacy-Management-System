using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;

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

/// <summary>
/// What one person may see: their own uploads, plus files attached to prescriptions at their branch.
/// </summary>
public sealed record FileScope(Guid UserId, Guid? BranchId)
{
    /// <summary>Null means no limit, which only a Super Admin gets.</summary>
    public static FileScope? For(ICurrentUserService user) =>
        user.IsInRole(SystemRoles.SuperAdmin) ? null : new FileScope(user.RequireUserId(), user.BranchId);
}

public interface IStoredFileRepository
{
    Task<StoredFile?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<StoredFile?> FindVisibleAsync(
        Guid id,
        FileScope? scope,
        CancellationToken cancellationToken = default);

    /// <summary>The prescription numbers each file is attached to.</summary>
    Task<ILookup<Guid, string>> PrescriptionNumbersAsync(
        IReadOnlyCollection<Guid> fileIds,
        CancellationToken cancellationToken = default);

    Task<(IReadOnlyList<StoredFile> Items, int Total)> ListAsync(
        FileScope? scope,
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    void Add(StoredFile file);

    void Remove(StoredFile file);
}
