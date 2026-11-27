namespace FFS.Implementation.Interfaces.Core;

public sealed record BranchStatistics(int StaffCount, int StockUnits, decimal StockValue);

/// <summary>
/// Cross-aggregate read model for branch views (staff and stock rollups).
/// </summary>
public interface IBranchStatisticsQuery
{
    Task<IReadOnlyDictionary<Guid, BranchStatistics>> GetAsync(
        IReadOnlyCollection<Guid> branchIds,
        CancellationToken cancellationToken = default);
}

public sealed record ShiftTotalsSnapshot(
    decimal Cash,
    decimal Card,
    decimal Mobile,
    decimal Payouts);

/// <summary>
/// Cash movements that belong to a drawer session, aggregated by payment method.
/// </summary>
public interface IShiftTotalsQuery
{
    Task<ShiftTotalsSnapshot> GetAsync(
        Guid branchId,
        DateTimeOffset from,
        DateTimeOffset to,
        DateOnly cashExpenseDate,
        CancellationToken cancellationToken = default);
}
