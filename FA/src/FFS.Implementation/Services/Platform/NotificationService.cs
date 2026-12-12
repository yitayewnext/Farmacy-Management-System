using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Core;
using FFS.Implementation.Interfaces.Jobs;
using FFS.Implementation.Interfaces.Platform;
using FFS.Infrastructure.Models.Core;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Platform;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Platform;

public sealed class NotificationService(
    INotificationFeedQuery feed,
    INotificationReadRepository readMarkers,
    IUserPreferenceRepository preferencesStore,
    IJobLedger jobs,
    ICurrentUserService currentUser,
    IClock clock,
    IUnitOfWork unitOfWork) : INotificationService
{
    private const int ReadKeyMaxLength = 200;
    private static readonly IReadOnlyDictionary<string, int> SeverityOrder =
        new Dictionary<string, int> { ["danger"] = 0, ["warning"] = 1, ["info"] = 2 };

    private static readonly IReadOnlyDictionary<string, int> KindOrder =
        new Dictionary<string, int>
        {
            [NotificationKinds.System] = 0,
            [NotificationKinds.Licence] = 1,
            [NotificationKinds.Expiry] = 2,
            [NotificationKinds.LowStock] = 3,
            [NotificationKinds.Requisition] = 4,
            [NotificationKinds.Claim] = 5,
            [NotificationKinds.Transfer] = 6,
            [NotificationKinds.Summary] = 7
        };

    public async Task<NotificationInboxDto> InboxAsync(CancellationToken cancellationToken)
    {
        var items = await BuildItemsAsync(cancellationToken);
        return new NotificationInboxDto
        {
            Items = items,
            Counts = new NotificationCountsDto
            {
                LowStock = items.Count(x => x.Kind == NotificationKinds.LowStock),
                Expiry = items.Count(x => x.Kind == NotificationKinds.Expiry),
                Claim = items.Count(x => x.Kind == NotificationKinds.Claim),
                Requisition = items.Count(x => x.Kind == NotificationKinds.Requisition),
                Transfer = items.Count(x => x.Kind == NotificationKinds.Transfer),
                Summary = items.Count(x => x.Kind == NotificationKinds.Summary),
                Licence = items.Count(x => x.Kind == NotificationKinds.Licence),
                System = items.Count(x => x.Kind == NotificationKinds.System)
            },
            Total = items.Count,
            Unread = items.Count(x => !x.Read)
        };
    }

    public async Task<NotificationActionResult> MarkReadAsync(
        MarkNotificationsReadRequest request,
        CancellationToken cancellationToken)
    {
        var userId = currentUser.RequireUserId();
        var keys = request.Ids
            .Where(id => !string.IsNullOrWhiteSpace(id))
            .Select(id => id.Trim())
            .Where(id => id.Length <= ReadKeyMaxLength)
            .Distinct(StringComparer.Ordinal)
            .ToList();

        if (keys.Count == 0)
        {
            return new NotificationActionResult { Updated = 0, Unread = await UnreadAsync(cancellationToken) };
        }

        var existing = (await readMarkers.ExistingKeysAsync(userId, keys, cancellationToken))
            .ToHashSet(StringComparer.Ordinal);

        var added = keys
            .Where(key => !existing.Contains(key))
            .Select(key => new NotificationRead
            {
                UserId = userId,
                NotificationKey = key,
                ReadAt = clock.UtcNow
            })
            .ToList();

        if (added.Count > 0)
        {
            readMarkers.AddRange(added);
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }

        return new NotificationActionResult
        {
            Updated = added.Count,
            Unread = await UnreadAsync(cancellationToken)
        };
    }

    public async Task<NotificationActionResult> MarkAllReadAsync(CancellationToken cancellationToken)
    {
        var items = await BuildItemsAsync(cancellationToken);
        return await MarkReadAsync(
            new MarkNotificationsReadRequest { Ids = items.Select(x => x.Id).ToList() },
            cancellationToken);
    }

    public async Task<NotificationActionResult> MarkUnreadAsync(
        string id,
        CancellationToken cancellationToken)
    {
        var userId = currentUser.RequireUserId();
        var key = id?.Trim() ?? string.Empty;
        if (key.Length == 0 || key.Length > ReadKeyMaxLength)
        {
            throw new ValidationAppException("id", "The notification reference is not valid.");
        }

        var existing = await readMarkers.FindAsync(userId, key, cancellationToken);
        if (existing is null)
        {
            return new NotificationActionResult
            {
                Updated = 0,
                Unread = await UnreadAsync(cancellationToken)
            };
        }

        readMarkers.Remove(existing);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return new NotificationActionResult
        {
            Updated = 1,
            Unread = await UnreadAsync(cancellationToken)
        };
    }

    private async Task<int> UnreadAsync(CancellationToken cancellationToken)
    {
        var items = await BuildItemsAsync(cancellationToken);
        return items.Count(x => !x.Read);
    }

    private async Task<IReadOnlyList<NotificationDto>> BuildItemsAsync(CancellationToken cancellationToken)
    {
        var userId = currentUser.RequireUserId();
        var scope = ServiceHelpers.BranchFilter(currentUser, null);
        var preferences = await preferencesStore.FindAsync(userId, cancellationToken: cancellationToken);

        var items = new List<NotificationDto>();

        // Licence and system alerts have no off switch: both stop the pharmacy from operating safely.
        items.AddRange(await LicencesAsync(userId, scope, cancellationToken));
        if (currentUser.IsInRole(SystemRoles.SuperAdmin))
        {
            items.AddRange(await FailedJobsAsync(cancellationToken));
        }

        if ((preferences?.LowStock ?? true) && CanAny(
                SystemPermissions.AddDrugItems,
                SystemPermissions.ApproveStockAdjustments,
                SystemPermissions.AuditStockCounts,
                SystemPermissions.ReceiveGrn))
        {
            items.AddRange(await LowStockAsync(scope, cancellationToken));
        }

        if ((preferences?.Expiry ?? true) && CanAny(
                SystemPermissions.AddDrugItems,
                SystemPermissions.ApproveStockAdjustments,
                SystemPermissions.AuditStockCounts,
                SystemPermissions.ReceiveGrn))
        {
            items.AddRange(await ExpiryAsync(scope, cancellationToken));
        }

        if ((preferences?.Claims ?? true) &&
            Can(SystemPermissions.ViewFinancialReports))
        {
            items.AddRange(await ClaimsAsync(scope, cancellationToken));
        }

        if ((preferences?.Requisitions ?? false) && CanAny(
                SystemPermissions.AuditStockCounts,
                SystemPermissions.ApproveStockAdjustments,
                SystemPermissions.ManageStaff))
        {
            items.AddRange(await RequisitionsAsync(scope, cancellationToken));
        }

        if (preferences?.Transfers ?? true)
        {
            var transfers = await feed.OpenTransfersAsync(scope, cancellationToken);
            items.AddRange(transfers.Select(x => new NotificationDto
            {
                Id = $"{NotificationKinds.Transfer}:{x.Id}:{x.Status}",
                Kind = NotificationKinds.Transfer,
                Title = $"Transfer {x.Number}",
                Detail = $"{x.Origin} → {x.Destination}",
                Meta = x.Status,
                Severity = "info",
                Route = "/branches/transfers"
            }));
        }

        var today = clock.Today;
        if ((preferences?.DailySummary ?? true) && CanAny(
                SystemPermissions.ProcessPosSales, SystemPermissions.VerifyPrescriptions, SystemPermissions.ViewFinancialReports))
        {
            var start = today.AddDays(-1);
            var digest = await feed.SalesDigestAsync(scope, start, today, cancellationToken);
            if (digest.Units > 0 || digest.Dispenses > 0)
            {
                items.Add(new NotificationDto
                {
                    Id = $"{NotificationKinds.Summary}:day:{start:yyyy-MM-dd}",
                    Kind = NotificationKinds.Summary,
                    Title = "Daily sales and dispensing summary",
                    Detail = $"{digest.Units} units sold · {digest.Dispenses} prescription dispenses",
                    Meta = PlatformMapper.Date(start),
                    Route = "/reports/movement"
                });
            }
        }

        if (preferences?.WeeklyReport == true && Can(SystemPermissions.ViewFinancialReports))
        {
            var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
            var start = monday.AddDays(-7);
            var digest = await feed.SalesDigestAsync(scope, start, monday, cancellationToken);
            if (digest.Units > 0)
            {
                items.Add(new NotificationDto
                {
                    Id = $"{NotificationKinds.Summary}:week:{start:yyyy-MM-dd}",
                    Kind = NotificationKinds.Summary,
                    Title = "Weekly sales and margin report",
                    Detail = $"{digest.Units} units sold",
                    Meta = $"Gross margin {PlatformMapper.Money(digest.GrossMargin)} · Week of {PlatformMapper.Date(start)}",
                    Route = "/reports/margin"
                });
            }
        }

        var readKeys = (await readMarkers.KeysAsync(userId, cancellationToken))
            .ToHashSet(StringComparer.Ordinal);

        return items
            .Select(item => item.Read || !readKeys.Contains(item.Id)
                ? item
                : Copy(item, read: true))
            .OrderBy(item => SeverityOrder.GetValueOrDefault(item.Severity, 9))
            .ThenBy(item => KindOrder.GetValueOrDefault(item.Kind, 9))
            .ThenBy(item => item.Title, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private async Task<List<NotificationDto>> LicencesAsync(
        Guid userId,
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var signals = await feed.LicencesAsync(
            scope, clock.Today.AddDays(AlertFactory.LicenceHorizonDays), cancellationToken);

        return signals
            .Where(signal => signal.Subject switch
            {
                LicenceSubjects.Staff => signal.Id == userId || Can(SystemPermissions.ManageStaff),
                LicenceSubjects.Branch => Can(SystemPermissions.ManageBranches),
                _ => Can(SystemPermissions.ManageSettings)
            })
            .Select(signal => AlertFactory.Licence(
                signal, clock.Today, own: signal.Subject == LicenceSubjects.Staff && signal.Id == userId))
            .ToList();
    }

    private async Task<List<NotificationDto>> FailedJobsAsync(CancellationToken cancellationToken)
    {
        var latest = await jobs.LatestAsync(JobNames.All, cancellationToken);

        return latest
            .Where(run => run.Status == JobStatuses.Failed)
            .Select(run => new NotificationDto
            {
                Id = $"{NotificationKinds.System}:{run.Job}:{run.Period}",
                Kind = NotificationKinds.System,
                Title = $"Background job failed: {run.Job}",
                Detail = run.Detail,
                Meta = PlatformMapper.Date(DateOnly.FromDateTime(run.StartedAt.LocalDateTime)),
                Severity = "danger",
                Route = "/setting"
            })
            .ToList();
    }

    private async Task<List<NotificationDto>> LowStockAsync(
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var signals = await feed.LowStockAsync(scope, cancellationToken);

        return signals.Select(AlertFactory.LowStock).ToList();
    }

    private async Task<List<NotificationDto>> ExpiryAsync(
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var signals = await feed.ExpiringAsync(
            scope, clock.Today.AddDays(AlertFactory.ExpiryHorizonDays), cancellationToken);

        return signals.Select(signal => AlertFactory.Expiry(signal, clock.Today)).ToList();
    }

    private async Task<List<NotificationDto>> ClaimsAsync(
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var signals = await feed.OpenClaimsAsync(scope, cancellationToken);

        return signals.Select(claim => new NotificationDto
        {
            Id = $"{NotificationKinds.Claim}:{claim.ClaimId}",
            Kind = NotificationKinds.Claim,
            Title = $"Claim {claim.Number}",
            Detail = $"{claim.PayerName} · {claim.CustomerName}",
            Meta = $"{claim.Status} · {PlatformMapper.Money(claim.Claimed)} claimed",
            Severity = "warning",
            Route = "/billing/claims"
        }).ToList();
    }

    private async Task<List<NotificationDto>> RequisitionsAsync(
        Guid? scope,
        CancellationToken cancellationToken)
    {
        var signals = await feed.PendingRequisitionsAsync(scope, cancellationToken);

        return signals.Select(requisition =>
        {
            var raisedBy = string.IsNullOrWhiteSpace(requisition.RequestedByName)
                ? "Unknown staff"
                : requisition.RequestedByName;
            var branchName = string.IsNullOrWhiteSpace(requisition.BranchName)
                ? "Unknown branch"
                : requisition.BranchName;

            return new NotificationDto
            {
                Id = $"{NotificationKinds.Requisition}:{requisition.RequisitionId}",
                Kind = NotificationKinds.Requisition,
                Title = $"Requisition {requisition.Number}",
                Detail = $"{branchName} · {requisition.Urgency} · " +
                         $"{requisition.LineCount} {(requisition.LineCount == 1 ? "line" : "lines")}",
                Meta = $"Raised by {raisedBy} · {PlatformMapper.Date(DateOnly.FromDateTime(requisition.CreatedAt.LocalDateTime))}",
                Severity = requisition.Urgency == RequisitionUrgencies.Urgent ? "danger" : "warning",
                Route = "/branches/requisitions"
            };
        }).ToList();
    }

    private bool Can(string permission) =>
        currentUser.IsInRole(SystemRoles.SuperAdmin) || currentUser.HasPermission(permission);

    private bool CanAny(params string[] permissions) =>
        currentUser.IsInRole(SystemRoles.SuperAdmin) ||
        permissions.Any(currentUser.HasPermission);

    private static NotificationDto Copy(NotificationDto item, bool read) => new()
    {
        Id = item.Id,
        Kind = item.Kind,
        Title = item.Title,
        Detail = item.Detail,
        Meta = item.Meta,
        Severity = item.Severity,
        Route = item.Route,
        Read = read
    };
}
