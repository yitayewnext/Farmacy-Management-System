using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Jobs;
using FFS.Implementation.Interfaces.Platform;
using FFS.Implementation.Services.Platform;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Constants;
using FFS.Shared.Time;
using Microsoft.Extensions.Options;

namespace FFS.Implementation.Services.Jobs;

/// <summary>Records when stock, expiry and licence alerts start and stop being true.</summary>
public sealed class AlertScanJob(
    INotificationFeedQuery feed,
    IJobStore store,
    IUnitOfWork unitOfWork,
    IClock clock,
    IOptions<JobOptions> options) : IScheduledJob
{
    public string Name => JobNames.AlertScan;
    public string Title => "Stock and licence scan";
    public string Description => "Records new low-stock, expiry and licence alerts, and closes resolved ones.";
    public bool Enabled => true;
    public TimeOnly DueAt => options.Value.RunAt;
    public string Period(DateOnly today) => today.ToString("yyyy-MM-dd");

    public async Task<string> RunAsync(CancellationToken cancellationToken)
    {
        var today = clock.Today;
        var current = new Dictionary<string, (NotificationDto Alert, Guid? BranchId)>();

        foreach (var branch in await store.ActiveBranchesAsync(cancellationToken))
        {
            foreach (var signal in await feed.LowStockAsync(branch.Id, cancellationToken))
            {
                var alert = AlertFactory.LowStock(signal);
                current[$"{alert.Id}:{branch.Id}"] = (alert, branch.Id);
            }

            foreach (var signal in await feed.ExpiringAsync(
                         branch.Id, today.AddDays(AlertFactory.ExpiryHorizonDays), cancellationToken))
            {
                var alert = AlertFactory.Expiry(signal, today);
                current[alert.Id] = (alert, branch.Id);
            }
        }

        foreach (var signal in await feed.LicencesAsync(
                     null, today.AddDays(AlertFactory.LicenceHorizonDays), cancellationToken))
        {
            var alert = AlertFactory.Licence(signal, today);
            current[alert.Id] = (alert, signal.BranchId);
        }

        var now = clock.UtcNow;
        var stored = (await store.NotificationsAsync(cancellationToken)).ToDictionary(x => x.Key);
        var raised = 0;
        var resolved = 0;

        foreach (var (key, (alert, branchId)) in current)
        {
            if (!stored.TryGetValue(key, out var row))
            {
                row = new Notification { Key = key, Kind = alert.Kind, BranchId = branchId, RaisedAt = now };
                store.Add(row);
                raised++;
            }
            else if (row.ResolvedAt is not null || (row.Severity == "warning" && alert.Severity == "danger"))
            {
                // Back again, or worse than before: either way it is news.
                row.ResolvedAt = null;
                row.RaisedAt = now;
                raised++;
            }

            row.Title = alert.Title;
            row.Detail = alert.Detail;
            row.Severity = alert.Severity;
        }

        foreach (var row in stored.Values.Where(x => x.ResolvedAt is null && !current.ContainsKey(x.Key)))
        {
            row.ResolvedAt = now;
            resolved++;
        }

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return $"{current.Count} open alerts: {raised} new, {resolved} resolved.";
    }
}
