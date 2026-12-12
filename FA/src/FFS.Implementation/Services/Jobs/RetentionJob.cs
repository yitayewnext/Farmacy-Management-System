using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Jobs;
using FFS.Implementation.Services.Common;
using FFS.Shared.Constants;
using FFS.Shared.Time;
using Microsoft.Extensions.Options;

namespace FFS.Implementation.Services.Jobs;

public sealed class RetentionJob(
    IJobStore store,
    IAuditWriter audit,
    IUnitOfWork unitOfWork,
    IClock clock,
    IOptions<JobOptions> options) : IScheduledJob
{
    private const int HistoryDays = 180;
    private readonly JobOptions _options = options.Value;

    public string Name => JobNames.Retention;
    public string Title => "Clean-up";
    public string Description => _options.AuditRetentionDays > 0
        ? $"Deletes audit entries older than {_options.AuditRetentionDays} days (never controlled-drug entries) and old job history."
        : "Deletes old job and alert history. Audit entries are kept for ever.";
    public bool Enabled => true;
    public TimeOnly DueAt => _options.RunAt;
    public string Period(DateOnly today) => today.ToString("yyyy-MM-dd");

    public async Task<string> RunAsync(CancellationToken cancellationToken)
    {
        var history = await store.DeleteHistoryBeforeAsync(clock.UtcNow.AddDays(-HistoryDays), cancellationToken);
        if (_options.AuditRetentionDays == 0) return $"Removed {history} old history records.";

        var removed = await store.DeleteAuditBeforeAsync(
            clock.UtcNow.AddDays(-_options.AuditRetentionDays), cancellationToken);
        if (removed > 0)
        {
            audit.Write("Audit entries deleted", "AuditEntry", null,
                $"{removed} entries older than {_options.AuditRetentionDays} days were deleted by the retention policy.",
                AuditCategories.Settings, AuditSeverities.Warning);
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }

        return $"Removed {removed} audit entries and {history} old history records.";
    }
}
