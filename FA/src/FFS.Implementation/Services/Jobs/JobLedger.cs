using FFS.Implementation.Interfaces.Jobs;
using FFS.Infrastructure.DataContexts;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Constants;
using FFS.Shared.Time;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FFS.Implementation.Services.Jobs;

/// <summary>Uses a context of its own per call, so a job that fails mid-way cannot lose its run record.</summary>
public sealed class JobLedger(IServiceScopeFactory scopes, IClock clock) : IJobLedger
{
    private const int MaxAttempts = 3;
    private const int DetailLength = 500;
    private static readonly TimeSpan RetryDelay = TimeSpan.FromMinutes(15);

    /// <summary>A run still open after this long belongs to a process that died.</summary>
    private static readonly TimeSpan Abandoned = TimeSpan.FromHours(1);

    public async Task<Guid?> ClaimAsync(
        string job, string period, bool retryAtOnce = false, CancellationToken cancellationToken = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<FFSDbContext>();
        var now = clock.UtcNow;

        var existing = await Find(db, job, period, cancellationToken);
        if (existing is null)
        {
            var run = new JobRun { Job = job, Period = period, Status = JobStatuses.Running, StartedAt = now };
            db.JobRuns.Add(run);
            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return run.Id;
            }
            catch (DbUpdateException)
            {
                // Expected when another instance reserved the period first; anything else is a real failure.
                if (await Find(db, job, period, cancellationToken) is null) throw;
                return null;
            }
        }

        var attemptsLeft = retryAtOnce || existing.Attempts < MaxAttempts;
        var retryable = attemptsLeft && existing.Status switch
        {
            JobStatuses.Failed => retryAtOnce || existing.FinishedAt <= now - RetryDelay,
            JobStatuses.Running => existing.StartedAt <= now - Abandoned,
            _ => false
        };
        if (!retryable) return null;

        var claimed = await db.JobRuns
            .Where(x => x.Id == existing.Id && x.Attempts == existing.Attempts && x.Status == existing.Status)
            .ExecuteUpdateAsync(set => set
                .SetProperty(x => x.Status, JobStatuses.Running)
                .SetProperty(x => x.Attempts, x => x.Attempts + 1)
                .SetProperty(x => x.StartedAt, now)
                .SetProperty(x => x.FinishedAt, (DateTimeOffset?)null), cancellationToken);
        return claimed == 1 ? existing.Id : null;
    }

    public async Task CompleteAsync(Guid runId, bool succeeded, string detail)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<FFSDbContext>();
        var status = succeeded ? JobStatuses.Succeeded : JobStatuses.Failed;
        var text = detail.Length > DetailLength ? detail[..DetailLength] : detail;
        var now = clock.UtcNow;

        // No cancellation: the outcome must be recorded even while the host is shutting down.
        await db.JobRuns.Where(x => x.Id == runId).ExecuteUpdateAsync(set => set
            .SetProperty(x => x.Status, status)
            .SetProperty(x => x.FinishedAt, now)
            .SetProperty(x => x.Detail, text));
    }

    public async Task<IReadOnlyList<JobRun>> LatestAsync(
        IReadOnlyCollection<string> jobs, CancellationToken cancellationToken = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<FFSDbContext>();
        var latest = new List<JobRun>();
        foreach (var job in jobs)
        {
            var run = await db.JobRuns.AsNoTracking()
                .Where(x => x.Job == job)
                .OrderByDescending(x => x.StartedAt)
                .FirstOrDefaultAsync(cancellationToken);
            if (run is not null) latest.Add(run);
        }

        return latest;
    }

    private static Task<JobRun?> Find(
        FFSDbContext db, string job, string period, CancellationToken cancellationToken) =>
        db.JobRuns.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Job == job && x.Period == period, cancellationToken);
}
