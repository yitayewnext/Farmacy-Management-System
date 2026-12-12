using System.Text;
using FFS.Implementation.Interfaces.Auth;
using FFS.Implementation.Interfaces.Jobs;
using FFS.Implementation.Interfaces.Platform;
using FFS.Implementation.Services.Platform;
using FFS.Infrastructure.Models.Auth;
using FFS.Infrastructure.Models.Core;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FFS.Implementation.Services.Jobs;

/// <summary>
/// Sends one email per opted-in user. Every recipient is claimed in the ledger first, so a retry
/// after a partial failure never emails the same person twice.
/// </summary>
public abstract class SummaryEmailJob(
    IJobStore store,
    IJobLedger ledger,
    IRolePermissionRepository overrides,
    IEmailSender email,
    IClock clock,
    IOptions<JobOptions> options,
    ILogger logger) : IScheduledJob
{
    protected IClock Clock => clock;

    public abstract string Name { get; }
    public abstract string Title { get; }
    public abstract string Description { get; }
    public bool Enabled => options.Value.SummaryEmails && email.Enabled;
    public TimeOnly DueAt => options.Value.SummaryAt;
    public abstract string Period(DateOnly today);

    public async Task<string> RunAsync(CancellationToken cancellationToken)
    {
        var period = Period(clock.Today);
        var granted = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        var sent = 0;
        var failed = 0;

        foreach (var recipient in await store.RecipientsAsync(cancellationToken))
        {
            var user = recipient.User;
            var everyBranch = user.RoleCode == SystemRoles.SuperAdmin;
            if (!everyBranch && user.BranchId is null) continue;

            if (!granted.TryGetValue(user.RoleCode, out var permissions))
            {
                granted[user.RoleCode] = permissions = await PermissionsAsync(user.RoleCode, cancellationToken);
            }

            var message = await ComposeAsync(
                user, recipient.Preference ?? new UserPreference(), permissions,
                everyBranch ? null : user.BranchId, cancellationToken);
            if (message is null) continue;

            if (await ledger.ClaimAsync(
                    $"{Name}-email", $"{period}:{user.Id}", retryAtOnce: true, cancellationToken)
                is not { } claim) continue;
            try
            {
                await email.SendAsync(message, cancellationToken);
                await ledger.CompleteAsync(claim, true, string.Empty);
                sent++;
            }
            catch (Exception exception)
            {
                await ledger.CompleteAsync(claim, false, exception.GetType().Name);
                if (cancellationToken.IsCancellationRequested) throw;
                logger.LogWarning("A {Job} email could not be sent ({FailureType}).", Name, exception.GetType().Name);
                failed++;
            }
        }

        return failed == 0
            ? $"Sent {sent} emails."
            : throw new BusinessRuleAppException($"Sent {sent} emails; {failed} could not be delivered.");
    }

    protected abstract Task<EmailMessage?> ComposeAsync(
        AppUser user, UserPreference preference, HashSet<string> permissions, Guid? branchId,
        CancellationToken cancellationToken);

    private async Task<HashSet<string>> PermissionsAsync(string role, CancellationToken cancellationToken)
    {
        var permissions = new HashSet<string>(RolePermissionMatrix.For(role), StringComparer.OrdinalIgnoreCase);
        if (role == SystemRoles.SuperAdmin) return permissions;

        foreach (var item in await overrides.ListAsync([role], cancellationToken: cancellationToken))
        {
            if (item.Granted) permissions.Add(item.PermissionCode);
            else permissions.Remove(item.PermissionCode);
        }

        return permissions;
    }
}

public sealed class DailySummaryJob(
    INotificationFeedQuery feed,
    IJobStore store,
    IJobLedger ledger,
    IRolePermissionRepository overrides,
    IEmailSender email,
    IClock clock,
    IOptions<JobOptions> options,
    ILogger<DailySummaryJob> logger)
    : SummaryEmailJob(store, ledger, overrides, email, clock, options, logger)
{
    private const int ListedAlerts = 10;
    private readonly IJobStore _store = store;
    private readonly Dictionary<Guid, SalesDigestSignal> _digests = [];
    private IReadOnlyList<Notification>? _alerts;

    public override string Name => JobNames.DailySummary;
    public override string Title => "Daily summary email";
    public override string Description => "Yesterday's activity and new stock alerts, for staff who turned on Daily summary.";
    public override string Period(DateOnly today) => today.ToString("yyyy-MM-dd");

    protected override async Task<EmailMessage?> ComposeAsync(
        AppUser user, UserPreference preference, HashSet<string> permissions, Guid? branchId,
        CancellationToken cancellationToken)
    {
        if (!preference.DailySummary) return null;

        var yesterday = Clock.Today.AddDays(-1);
        var body = new StringBuilder();

        if (permissions.Overlaps([
                SystemPermissions.ProcessPosSales, SystemPermissions.VerifyPrescriptions,
                SystemPermissions.ViewFinancialReports]))
        {
            if (!_digests.TryGetValue(branchId ?? Guid.Empty, out var digest))
            {
                digest = await feed.SalesDigestAsync(branchId, yesterday, Clock.Today, cancellationToken);
                _digests[branchId ?? Guid.Empty] = digest;
            }

            if (digest.Units > 0 || digest.Dispenses > 0)
            {
                body.AppendLine($"{digest.Units} units sold, {digest.Dispenses} prescription dispenses.").AppendLine();
            }
        }

        if (permissions.Overlaps([
                SystemPermissions.AddDrugItems, SystemPermissions.ApproveStockAdjustments,
                SystemPermissions.AuditStockCounts, SystemPermissions.ReceiveGrn]))
        {
            _alerts ??= await _store.RaisedSinceAsync(Clock.UtcNow.AddDays(-1), cancellationToken);
            var mine = _alerts
                .Where(x => branchId is null || x.BranchId == branchId)
                .Where(x => (x.Kind == NotificationKinds.LowStock && preference.LowStock) ||
                            (x.Kind == NotificationKinds.Expiry && preference.Expiry))
                .OrderBy(x => x.Severity == "danger" ? 0 : 1)
                .ThenBy(x => x.Title, StringComparer.OrdinalIgnoreCase)
                .ToList();
            if (mine.Count > 0)
            {
                body.AppendLine($"New stock alerts: {mine.Count}");
                foreach (var alert in mine.Take(ListedAlerts))
                {
                    body.AppendLine($"- {alert.Title}: {alert.Detail}");
                }
                if (mine.Count > ListedAlerts)
                {
                    body.AppendLine($"...and {mine.Count - ListedAlerts} more in your FFS notifications.");
                }
            }
        }

        return body.Length == 0
            ? null
            : new EmailMessage(user.Email, $"FFS daily summary for {PlatformMapper.Date(yesterday)}",
                $"{body.ToString().TrimEnd()}\n\nTo stop these emails, turn off Daily summary in Settings.");
    }
}

public sealed class WeeklyReportJob(
    INotificationFeedQuery feed,
    IJobStore store,
    IJobLedger ledger,
    IRolePermissionRepository overrides,
    IEmailSender email,
    IClock clock,
    IOptions<JobOptions> options,
    ILogger<WeeklyReportJob> logger)
    : SummaryEmailJob(store, ledger, overrides, email, clock, options, logger)
{
    public override string Name => JobNames.WeeklyReport;
    public override string Title => "Weekly report email";
    public override string Description => "Last week's units and gross margin, for staff who turned on Weekly report.";
    public override string Period(DateOnly today) => Monday(today).ToString("yyyy-MM-dd");

    protected override async Task<EmailMessage?> ComposeAsync(
        AppUser user, UserPreference preference, HashSet<string> permissions, Guid? branchId,
        CancellationToken cancellationToken)
    {
        if (!preference.WeeklyReport || !permissions.Contains(SystemPermissions.ViewFinancialReports)) return null;

        var end = Monday(Clock.Today);
        var start = end.AddDays(-7);
        var digest = await feed.SalesDigestAsync(branchId, start, end, cancellationToken);
        return digest.Units == 0
            ? null
            : new EmailMessage(user.Email, $"FFS weekly report, week of {PlatformMapper.Date(start)}",
                $"Units sold: {digest.Units}\nGross margin: {PlatformMapper.Money(digest.GrossMargin)}\n" +
                $"Prescription dispenses: {digest.Dispenses}\n\n" +
                "To stop these emails, turn off Weekly report in Settings.");
    }

    private static DateOnly Monday(DateOnly day) => day.AddDays(-(((int)day.DayOfWeek + 6) % 7));
}
