using FFS.Implementation.DTOs.Platform;
using FFS.Infrastructure.Models.Auth;
using FFS.Infrastructure.Models.Core;
using FFS.Infrastructure.Models.Platform;

namespace FFS.Implementation.Interfaces.Jobs;

public sealed class JobOptions
{
    public const string SectionName = "Jobs";
    public const int MinAuditRetentionDays = 365;

    /// <summary>Runs the scheduler. Super admins can still start a job by hand when this is off.</summary>
    public bool Enabled { get; set; }

    /// <summary>Server-local time after which the nightly jobs run.</summary>
    public TimeOnly RunAt { get; set; } = new(2, 0);

    /// <summary>Server-local time after which the summary emails go out.</summary>
    public TimeOnly SummaryAt { get; set; } = new(7, 0);

    public bool SummaryEmails { get; set; }

    /// <summary>Folder for scheduled backups; empty turns them off.</summary>
    public string BackupDirectory { get; set; } = string.Empty;

    public int BackupKeep { get; set; } = 14;

    /// <summary>Deletes audit entries older than this; 0 keeps them for ever.</summary>
    public int AuditRetentionDays { get; set; }

    public bool IsValid =>
        BackupKeep >= 1 && (AuditRetentionDays == 0 || AuditRetentionDays >= MinAuditRetentionDays);
}

public interface IScheduledJob
{
    string Name { get; }
    string Title { get; }
    string Description { get; }

    /// <summary>False when the configuration this job depends on is missing.</summary>
    bool Enabled { get; }

    TimeOnly DueAt { get; }

    /// <summary>The period a run covers; a job succeeds at most once per period.</summary>
    string Period(DateOnly today);

    /// <summary>Does the work and returns a one-line outcome.</summary>
    Task<string> RunAsync(CancellationToken cancellationToken);
}

public interface IJobLedger
{
    /// <summary>
    /// Reserves a period, or returns null when it is done, running elsewhere or out of retries.
    /// With <paramref name="retryAtOnce"/> a failure can be claimed again without delay or limit,
    /// for steps inside a job that is itself limited.
    /// </summary>
    Task<Guid?> ClaimAsync(
        string job, string period, bool retryAtOnce = false, CancellationToken cancellationToken = default);

    Task CompleteAsync(Guid runId, bool succeeded, string detail);

    Task<IReadOnlyList<JobRun>> LatestAsync(
        IReadOnlyCollection<string> jobs, CancellationToken cancellationToken = default);
}

public interface IJobService
{
    Task<JobBoardDto> ListAsync(CancellationToken cancellationToken);

    Task<JobDto> RunNowAsync(string name, CancellationToken cancellationToken);

    /// <summary>Runs every enabled job whose time has come and whose period is not done yet.</summary>
    Task RunDueAsync(CancellationToken cancellationToken);
}

public sealed record DigestRecipient(AppUser User, UserPreference? Preference);

public interface IJobStore
{
    Task<IReadOnlyList<Branch>> ActiveBranchesAsync(CancellationToken cancellationToken);

    Task<IReadOnlyList<Notification>> NotificationsAsync(CancellationToken cancellationToken);

    Task<IReadOnlyList<Notification>> RaisedSinceAsync(DateTimeOffset since, CancellationToken cancellationToken);

    void Add(Notification notification);

    Task<IReadOnlyList<DigestRecipient>> RecipientsAsync(CancellationToken cancellationToken);

    /// <summary>Deletes old audit entries, always keeping the controlled-drug trail.</summary>
    Task<int> DeleteAuditBeforeAsync(DateTimeOffset cutoff, CancellationToken cancellationToken);

    Task<int> DeleteHistoryBeforeAsync(DateTimeOffset cutoff, CancellationToken cancellationToken);
}
