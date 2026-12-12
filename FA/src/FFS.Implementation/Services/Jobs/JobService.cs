using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Jobs;
using FFS.Implementation.Services.Common;
using FFS.Infrastructure.Models.Platform;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FFS.Implementation.Services.Jobs;

public sealed class JobService(
    IEnumerable<IScheduledJob> jobs,
    IJobLedger ledger,
    IServiceScopeFactory scopes,
    IEmailSender email,
    IAuditWriter audit,
    IUnitOfWork unitOfWork,
    IClock clock,
    IOptions<JobOptions> options,
    ILogger<JobService> logger) : IJobService
{
    private readonly IReadOnlyList<IScheduledJob> _jobs = jobs.ToList();

    public async Task<JobBoardDto> ListAsync(CancellationToken cancellationToken)
    {
        var latest = (await ledger.LatestAsync(_jobs.Select(x => x.Name).ToList(), cancellationToken))
            .ToDictionary(x => x.Job);
        return new JobBoardDto
        {
            SchedulerEnabled = options.Value.Enabled,
            EmailEnabled = email.Enabled,
            Jobs = _jobs.Select(x => Map(x, latest.GetValueOrDefault(x.Name))).ToList()
        };
    }

    public async Task<JobDto> RunNowAsync(string name, CancellationToken cancellationToken)
    {
        var job = _jobs.FirstOrDefault(x => x.Name == name)
            ?? throw new AppNotFoundException("That job does not exist.");
        if (!job.Enabled)
        {
            throw new BusinessRuleAppException($"{job.Title} is not configured on this server.");
        }

        audit.Write("Job started by hand", "Job", job.Name, $"{job.Title} was started by hand.",
            AuditCategories.Settings);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        await RunAsync(job, $"manual:{clock.UtcNow:yyyyMMddHHmmssfffffff}", cancellationToken);
        var run = (await ledger.LatestAsync([job.Name], cancellationToken)).FirstOrDefault();
        return Map(job, run);
    }

    public async Task RunDueAsync(CancellationToken cancellationToken)
    {
        var now = TimeOnly.FromDateTime(clock.LocalNow);
        foreach (var job in _jobs.Where(x => x.Enabled && now >= x.DueAt))
        {
            await RunAsync(job, job.Period(clock.Today), cancellationToken);
        }
    }

    private async Task RunAsync(IScheduledJob job, string period, CancellationToken cancellationToken)
    {
        if (await ledger.ClaimAsync(job.Name, period, cancellationToken: cancellationToken) is not { } runId) return;

        try
        {
            // A scope per job keeps one job's tracked or failed changes out of the next.
            await using var scope = scopes.CreateAsyncScope();
            var fresh = scope.ServiceProvider.GetServices<IScheduledJob>().Single(x => x.Name == job.Name);
            var detail = await fresh.RunAsync(cancellationToken);
            await ledger.CompleteAsync(runId, true, detail);
            logger.LogInformation("Job {Job} finished: {Detail}", job.Name, detail);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            await ledger.CompleteAsync(runId, false, "Interrupted before it finished.");
            throw;
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Job {Job} failed.", job.Name);
            await ledger.CompleteAsync(runId, false,
                exception is AppException ? exception.Message : $"Failed ({exception.GetType().Name}). See the server log.");
        }
    }

    private static JobDto Map(IScheduledJob job, JobRun? run) => new()
    {
        Name = job.Name,
        Title = job.Title,
        Description = job.Description,
        Enabled = job.Enabled,
        DueAt = job.DueAt.ToString("HH:mm"),
        LastStatus = run?.Status,
        LastStartedAt = run?.StartedAt,
        LastFinishedAt = run?.FinishedAt,
        LastDetail = run?.Detail ?? string.Empty
    };
}
