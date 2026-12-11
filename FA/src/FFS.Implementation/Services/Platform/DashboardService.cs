using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Billing;
using FFS.Implementation.Interfaces.Dispensing;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Platform;

/// <summary>
/// Composes the module KPIs into the home-page summary, so the browser no longer downloads
/// every invoice and batch to compute it. Each part is branch-scoped by the module it comes from.
/// </summary>
public sealed class DashboardService(
    IReportService reports,
    IInventoryService inventory,
    IDispensingService dispensing,
    IBillingService billing,
    ICurrentUserService currentUser,
    IClock clock) : IDashboardService
{
    private const int TrendDays = 30;

    public async Task<DashboardSummaryDto> GetSummaryAsync(Guid? branchId, CancellationToken cancellationToken)
    {
        var financial = currentUser.HasPermission(SystemPermissions.ViewFinancialReports);
        var sells = financial || currentUser.HasPermission(SystemPermissions.ProcessPosSales);

        MoneyTotalsDto? revenue = null;
        MoneyTotalsDto? previous = null;
        if (financial)
        {
            revenue = (await reports.GetSalesSummaryAsync(
                new ReportRange { Days = TrendDays }, branchId, cancellationToken)).Totals;
            var today = clock.Today;
            previous = (await reports.GetSalesSummaryAsync(
                new ReportRange { From = today.AddDays(-(2 * TrendDays - 1)), To = today.AddDays(-TrendDays) },
                branchId, cancellationToken)).Totals;
        }

        var stock = await inventory.GetKpisAsync(branchId, cancellationToken);
        var clinical = await dispensing.GetKpisAsync(branchId, cancellationToken);
        var money = await billing.GetKpisAsync(branchId, cancellationToken);
        var recent = sells
            ? (await billing.ListInvoicesAsync(new PageRequest { Page = 1, PageSize = 5 }, branchId,
                null, null, null, cancellationToken)).Items
            : [];

        return new DashboardSummaryDto
        {
            Revenue = revenue,
            PreviousRevenue = previous,
            PendingPrescriptions = clinical.PendingPrescriptions - clinical.PartialPrescriptions,
            PartialPrescriptions = clinical.PartialPrescriptions,
            LowStockCount = stock.LowStockCount,
            OutOfStockCount = stock.OutOfStockCount,
            ExpiringSoonCount = stock.ExpiringSoonCount,
            InsuranceReceivable = money.InsuranceReceivable,
            OpenClaims = money.OpenClaims,
            RecentInvoices = recent
        };
    }
}
