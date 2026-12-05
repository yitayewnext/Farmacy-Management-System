using FFS.Infrastructure.Models.Dispensing;
using FFS.Infrastructure.Models.Inventory;

namespace FFS.Implementation.Interfaces.Platform;

public sealed record SalesLineRow(
    Guid MedicineId,
    int Quantity,
    decimal LineTotal,
    decimal CostPrice,
    string Category,
    string Schedule,
    DateOnly IssuedAt,
    string Number);

public interface IReportQuery
{
    Task<IReadOnlyList<SalesLineRow>> SalesLinesAsync(
        DateOnly? from,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Medicine>> ActiveMedicinesAsync(
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Medicine>> MedicinesByCategoryAsync(
        string category,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyDictionary<Guid, int>> OnHandAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<StockAdjustment>> ExpiredAdjustmentsAsync(
        Guid? branchId,
        DateTimeOffset? from,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Batch>> ExpiryBatchesAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyDictionary<Guid, string>> BranchNamesAsync(
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ControlledEntry>> ControlledEntriesAsync(
        Guid? branchId,
        DateTimeOffset? from,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Batch>> FindBatchesAsync(
        string needle,
        Guid? branchId,
        int take,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyDictionary<string, int>> SoldUnitsByBatchAsync(
        IReadOnlyCollection<string> batchNumbers,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<string>> SoldBatchNumbersAsync(
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Batch>> BatchesByNumberAsync(
        string batchNo,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<DispenseLine>> DispenseLinesByBatchAsync(
        string batchNo,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<DispenseReturn>> ReturnsByBatchAsync(
        string batchNo,
        Guid? branchId,
        CancellationToken cancellationToken = default);
}
