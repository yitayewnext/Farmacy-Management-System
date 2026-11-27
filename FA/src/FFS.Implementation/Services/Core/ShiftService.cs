using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Auth;
using FFS.Implementation.Interfaces.Core;
using FFS.Infrastructure.Models.Core;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Core;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Domain;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Core;

public sealed class ShiftService(
    IShiftRepository shifts,
    IShiftTotalsQuery shiftTotals,
    IBranchRepository branches,
    IUserAccountRepository users,
    ICurrentUserService currentUser,
    IDocumentNumberGenerator numbers,
    IAuditWriter audit,
    IClock clock,
    IUnitOfWork unitOfWork) : IShiftService
{
    public async Task<PagedResult<ShiftDto>> ListAsync(
        PageRequest page,
        Guid? branchId,
        bool openOnly,
        CancellationToken cancellationToken)
    {
        var resolvedBranch = branchId ?? (currentUser.IsInRole(SystemRoles.SuperAdmin) ? null : currentUser.BranchId);
        var (items, total) = await shifts.ListAsync(
            resolvedBranch,
            openOnly,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var totals = await TotalsByBranchAsync(items, cancellationToken);
        return PagedResult<ShiftDto>.From(
            items.Select(x => Map(x, totals.GetValueOrDefault(x.Id))).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<ShiftDto> OpenAsync(OpenShiftRequest request, CancellationToken cancellationToken)
    {
        if (request.OpeningFloat < 0)
        {
            throw new ValidationAppException("openingFloat", "The opening float cannot be negative.");
        }

        var branchId = ServiceHelpers.ResolveBranch(currentUser, request.BranchId);
        var branch = await ServiceHelpers.LoadBranchAsync(branches, branchId, cancellationToken);
        if (!string.Equals(branch.State, BranchStates.Active, StringComparison.OrdinalIgnoreCase))
        {
            throw new BusinessRuleAppException("This branch is not active, so the drawer cannot be opened.");
        }

        var staffId = currentUser.RequireUserId();
        var alreadyOpen = await shifts.HasOpenShiftAsync(staffId, branchId, cancellationToken);
        if (alreadyOpen)
        {
            throw new ConflictAppException("You already have an open shift at this branch.");
        }

        var shift = new StaffShift
        {
            Number = await numbers.NextAsync(DocumentDefaults.Shift, cancellationToken),
            StaffId = staffId,
            BranchId = branchId,
            OpenedAt = clock.UtcNow,
            OpeningFloat = MoneyMath.Round(request.OpeningFloat),
            Note = request.Note?.Trim() ?? string.Empty
        };

        shifts.Add(shift);
        audit.Write("Drawer opened", "Shift", shift.Id.ToString(),
            $"{shift.Number} opened with a {MoneyMath.Round(request.OpeningFloat)} opening float.",
            AuditCategories.Finance, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        shift.Staff = await ServiceHelpers.LoadUserAsync(users, staffId, cancellationToken);
        shift.Branch = branch;
        return Map(shift, null);
    }

    public async Task<ShiftDto> CloseAsync(
        Guid shiftId,
        CloseShiftRequest request,
        CancellationToken cancellationToken)
    {
        if (request.CountedCash < 0)
        {
            throw new ValidationAppException("countedCash", "The counted cash cannot be negative.");
        }

        var shift = await shifts.FindWithDetailsAsync(shiftId, cancellationToken)
            ?? throw new AppNotFoundException("The shift was not found.");

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) && shift.StaffId != currentUser.UserId)
        {
            throw new ForbiddenAppException("You can only close your own shift.");
        }

        var closedAt = clock.UtcNow;
        var totals = await TotalsAsync(shift.BranchId, shift.OpenedAt, closedAt, cancellationToken);

        shift.Close(
            closedAt,
            totals.Cash,
            totals.Card,
            totals.Mobile,
            totals.Payouts,
            request.CountedCash,
            request.Note);

        var expected = shift.ExpectedCash;
        var variance = shift.Variance;

        audit.Write("Drawer closed", "Shift", shift.Id.ToString(),
            variance == 0m
                ? $"{shift.Number} balanced exactly at {expected}."
                : $"{shift.Number} closed with a variance of {variance}.",
            AuditCategories.Finance,
            Math.Abs(variance) > AppDefaults.DrawerTolerance ? AuditSeverities.Warning : AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        return Map(shift, totals);
    }

    private async Task<ShiftTotals> TotalsAsync(
        Guid branchId,
        DateTimeOffset from,
        DateTimeOffset to,
        CancellationToken cancellationToken)
    {
        var snapshot = await shiftTotals.GetAsync(branchId, from, to, clock.Today, cancellationToken);
        return new ShiftTotals(snapshot.Cash, snapshot.Card, snapshot.Mobile, snapshot.Payouts);
    }

    private async Task<Dictionary<Guid, ShiftTotals>> TotalsByBranchAsync(
        IReadOnlyCollection<StaffShift> shifts,
        CancellationToken cancellationToken)
    {
        var totals = new Dictionary<Guid, ShiftTotals>();
        foreach (var shift in shifts)
        {
            totals[shift.Id] = shift.ClosedAt is null
                ? await TotalsAsync(shift.BranchId, shift.OpenedAt, clock.UtcNow, cancellationToken)
                : new ShiftTotals(shift.CashSales, shift.CardSales, shift.MobileSales, shift.Payouts);
        }

        return totals;
    }

    private static ShiftDto Map(StaffShift shift, ShiftTotals? totals)
    {
        var cash = totals?.Cash ?? shift.CashSales;
        var card = totals?.Card ?? shift.CardSales;
        var mobile = totals?.Mobile ?? shift.MobileSales;
        var payouts = totals?.Payouts ?? shift.Payouts;
        var expected = MoneyMath.Round(shift.OpeningFloat + cash - payouts);

        return new ShiftDto
        {
            Id = shift.Id,
            Number = shift.Number,
            StaffId = shift.StaffId,
            StaffName = shift.Staff?.Name ?? string.Empty,
            BranchId = shift.BranchId,
            BranchName = shift.Branch?.Name ?? string.Empty,
            OpenedAt = shift.OpenedAt,
            ClosedAt = shift.ClosedAt,
            OpeningFloat = shift.OpeningFloat,
            CashSales = MoneyMath.Round(cash),
            CardSales = MoneyMath.Round(card),
            MobileSales = MoneyMath.Round(mobile),
            Payouts = MoneyMath.Round(payouts),
            CountedCash = shift.CountedCash,
            Expected = expected,
            Variance = shift.CountedCash is { } counted
                ? MoneyMath.Round(counted - expected)
                : null,
            Status = shift.ClosedAt is null ? "Open" : "Closed",
            Note = shift.Note
        };
    }

    private sealed record ShiftTotals(decimal Cash, decimal Card, decimal Mobile, decimal Payouts);
}
