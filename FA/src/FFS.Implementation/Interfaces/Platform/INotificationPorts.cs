using FFS.Infrastructure.Models.Core;

namespace FFS.Implementation.Interfaces.Platform;

public sealed record LowStockSignal(
    Guid MedicineId,
    string Generic,
    string Brand,
    string Strength,
    int Units,
    int ReorderMin,
    int ReorderMax,
    Guid? PreferredSupplierId,
    string? SupplierName);

public sealed record ExpirySignal(
    Guid BatchId,
    string BatchNo,
    string Brand,
    string Strength,
    string Category,
    string Location,
    int QuantityOnHand,
    DateOnly Expiry,
    bool Quarantined);

public sealed record ClaimSignal(
    Guid ClaimId,
    string Number,
    string PayerName,
    string CustomerName,
    string Status,
    decimal Claimed);

public sealed record RequisitionSignal(
    Guid RequisitionId,
    string Number,
    Guid BranchId,
    string BranchName,
    string RequestedByName,
    string Urgency,
    int LineCount,
    DateTimeOffset CreatedAt);

public sealed record TransferSignal(Guid Id, string Number, string Status, string Origin, string Destination);

public sealed record SalesDigestSignal(long Units, decimal GrossMargin, int Dispenses);

/// <summary>A licence nearing or past its expiry. Subject is one of LicenceSubjects.</summary>
public sealed record LicenceSignal(
    string Subject, Guid Id, string Name, string Number, DateOnly Expires, Guid? BranchId);

public interface INotificationFeedQuery
{
    /// <summary>Licences expiring by the horizon; the pharmacy's own licence is in every scope.</summary>
    Task<IReadOnlyList<LicenceSignal>> LicencesAsync(
        Guid? branchId,
        DateOnly horizon,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<LowStockSignal>> LowStockAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ExpirySignal>> ExpiringAsync(
        Guid? branchId,
        DateOnly horizon,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ClaimSignal>> OpenClaimsAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<RequisitionSignal>> PendingRequisitionsAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<TransferSignal>> OpenTransfersAsync(
        Guid? branchId, CancellationToken cancellationToken = default);

    Task<SalesDigestSignal> SalesDigestAsync(
        Guid? branchId, DateOnly start, DateOnly end, CancellationToken cancellationToken = default);
}

public interface INotificationReadRepository
{
    Task<IReadOnlyCollection<string>> KeysAsync(
        Guid userId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyCollection<string>> ExistingKeysAsync(
        Guid userId,
        IReadOnlyCollection<string> keys,
        CancellationToken cancellationToken = default);

    Task<NotificationRead?> FindAsync(
        Guid userId,
        string notificationKey,
        CancellationToken cancellationToken = default);

    void AddRange(IEnumerable<NotificationRead> reads);

    void Remove(NotificationRead read);
}
