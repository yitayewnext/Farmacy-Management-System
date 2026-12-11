using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Implementation.Services.Common;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Platform;

/// <summary>Renders the same figures the report endpoints return as downloadable CSV.</summary>
public sealed class ReportExportService(
    IReportService reports,
    ICurrentUserService currentUser,
    IClock clock) : IReportExportService
{
    public async Task<ReportExportDto> ExportAsync(
        string report,
        ReportRange range,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var name = report?.Trim().ToLowerInvariant() ?? string.Empty;
        if (name == "controlled" && !currentUser.HasPermission(SystemPermissions.OverseeControlledDrugs))
        {
            throw new ForbiddenAppException("Exporting the controlled register requires controlled-drug oversight.");
        }

        if (name is "sales" or "margins" && !currentUser.HasPermission(SystemPermissions.ViewFinancialReports))
        {
            throw new ForbiddenAppException("Exporting sales and margins requires the financial-reports permission.");
        }

        var table = name switch
        {
            "sales" => Sales(await reports.GetSalesSummaryAsync(range, branchId, cancellationToken)),
            "movement" => Movement(await reports.GetMovementAsync(range, branchId, cancellationToken)),
            "margins" => Margins(await reports.GetMarginsAsync(range, branchId, cancellationToken)),
            "expiry" => Expiry(await reports.GetExpiryReportAsync(range, 30, branchId, cancellationToken)),
            "controlled" => Controlled(await reports.GetControlledReportAsync(range, branchId, cancellationToken)),
            _ => throw new ValidationAppException(
                "report", $"Choose one of: {string.Join(", ", IReportExportService.Reports)}.")
        };

        return new ReportExportDto
        {
            FileName = $"{name}-report-{clock.Today:yyyyMMdd}.csv",
            Content = table.ToString(),
            Rows = table.Rows
        };
    }

    private static CsvTable Sales(SalesSummaryDto report)
    {
        var table = new CsvTable("Date", "Revenue", "Units");
        foreach (var day in report.Daily)
        {
            table.Add(day.Date, day.Revenue, day.Units);
        }

        return table;
    }

    private static CsvTable Movement(IReadOnlyList<MovementRowDto> rows)
    {
        var table = new CsvTable(
            "Generic", "Brand", "Strength", "Category", "SKU", "On hand", "Units sold",
            "Units per day", "Days of cover", "Capital", "Band");
        foreach (var row in rows)
        {
            table.Add(row.Medicine.Generic, row.Medicine.Brand, row.Medicine.Strength, row.Medicine.Category,
                row.Medicine.Sku, row.Medicine.OnHand, row.Units, row.Velocity, row.DaysCover, row.Capital, row.Band);
        }

        return table;
    }

    private static CsvTable Margins(MarginReportDto report)
    {
        var table = new CsvTable("Category", "Medicines", "Units", "Revenue", "Cost", "Margin", "Margin %");
        foreach (var row in report.Categories)
        {
            table.Add(row.Category, row.Medicines, row.Units, row.Revenue, row.Cost, row.Margin, row.MarginPct);
        }

        table.Add("Total", null, report.Totals.Units, report.Totals.Revenue, report.Totals.Cost,
            report.Totals.Margin, report.Totals.MarginPct);
        return table;
    }

    private static CsvTable Expiry(ExpiryReportDto report)
    {
        var table = new CsvTable("Kind", "Date", "Medicine", "Category", "Batch", "Branch", "Units", "Value", "By", "Note");
        foreach (var row in report.WriteOffs)
        {
            table.Add("Written off", row.LoggedAt, row.Medicine?.Generic, row.Medicine?.Category, row.BatchNo,
                null, row.Qty, row.Value, row.User, row.Note);
        }

        foreach (var row in report.AtRiskBatches)
        {
            table.Add("At risk", row.Expiry, row.MedicineName, null, row.BatchNo, row.BranchName,
                row.Qty, row.Value, null, null);
        }

        foreach (var row in report.ExpiredBatches)
        {
            table.Add("Expired on shelf", row.Expiry, row.MedicineName, null, row.BatchNo, row.BranchName,
                row.Qty, row.Value, null, row.Quarantined ? "Quarantined" : null);
        }

        return table;
    }

    private static CsvTable Controlled(ControlledReportDto report)
    {
        var table = new CsvTable(
            "Logged at", "Medicine", "Schedule", "Direction", "Quantity", "Balance after", "Patient",
            "Prescriber", "Pharmacist", "Prescription", "Branch", "Note");
        foreach (var row in report.Rows)
        {
            table.Add(row.LoggedAt, row.Medicine?.Generic, row.Schedule, row.Direction, row.Quantity,
                row.BalanceAfter, row.Patient?.Name, row.DoctorName, row.Pharmacist, row.PrescriptionNumber,
                row.BranchName, row.Note);
        }

        return table;
    }
}
