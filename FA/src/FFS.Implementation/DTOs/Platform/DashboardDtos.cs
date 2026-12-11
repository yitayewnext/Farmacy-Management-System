using FFS.Implementation.DTOs.Billing;

namespace FFS.Implementation.DTOs.Platform;

/// <summary>Everything the home page needs in one branch-scoped call.</summary>
public sealed class DashboardSummaryDto
{
    /// <summary>Sales over the last 30 days; null without the financial-reports permission.</summary>
    public MoneyTotalsDto? Revenue { get; init; }

    /// <summary>Sales over the 30 days before that, for the trend; null without the permission.</summary>
    public MoneyTotalsDto? PreviousRevenue { get; init; }

    public int PendingPrescriptions { get; init; }
    public int PartialPrescriptions { get; init; }
    public int LowStockCount { get; init; }
    public int OutOfStockCount { get; init; }
    public int ExpiringSoonCount { get; init; }
    public decimal InsuranceReceivable { get; init; }
    public int OpenClaims { get; init; }

    /// <summary>The five latest invoices; empty for users who neither sell nor read financial reports.</summary>
    public IReadOnlyList<InvoiceDto> RecentInvoices { get; init; } = [];
}
