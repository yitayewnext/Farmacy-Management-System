using FFS.Infrastructure.Models.Core;

namespace FFS.Implementation.Interfaces.Core;

public interface IBranchRepository
{
    Task<IReadOnlyList<Branch>> ListAsync(
        bool includeArchived,
        CancellationToken cancellationToken = default);

    Task<Branch?> FindAsync(
        Guid id,
        bool includeArchived = true,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<bool> ExistsAsync(Guid id, CancellationToken cancellationToken = default);

    Task<bool> CodeExistsAsync(
        string code,
        Guid? excludeBranchId = null,
        CancellationToken cancellationToken = default);

    /// <summary>Short descriptions of documents still open at the branch, e.g. "2 open purchase order(s)".</summary>
    Task<IReadOnlyList<string>> OpenWorkAsync(Guid id, CancellationToken cancellationToken = default);

    void Add(Branch branch);
}

public interface IShiftRepository
{
    Task<(IReadOnlyList<StaffShift> Items, int Total)> ListAsync(
        Guid? branchId,
        bool openOnly,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<StaffShift?> FindWithDetailsAsync(
        Guid id,
        CancellationToken cancellationToken = default);

    Task<bool> HasOpenShiftAsync(
        Guid staffId,
        Guid branchId,
        CancellationToken cancellationToken = default);

    void Add(StaffShift shift);
}

public interface ISettingsRepository
{
    Task<OrganizationSettings?> FindAsync(
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(OrganizationSettings settings);
}

public interface IUserPreferenceRepository
{
    Task<UserPreference?> FindAsync(
        Guid userId,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(UserPreference preference);
}

public interface IDocumentSequenceRepository
{
    Task<DocumentSequence?> FindByNameAsync(
        string name,
        CancellationToken cancellationToken = default);

    void Add(DocumentSequence sequence);
}
