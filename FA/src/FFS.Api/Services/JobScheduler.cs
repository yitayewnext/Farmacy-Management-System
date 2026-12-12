using FFS.Implementation.Interfaces.Jobs;
using Microsoft.Extensions.Options;

namespace FFS.Api.Services;

/// <summary>
/// Checks every few minutes which jobs are due. The ledger decides whether one really runs, so a
/// server that was down at the scheduled time catches up, and several instances never double up.
/// </summary>
public sealed class JobScheduler(
    IServiceScopeFactory scopes,
    IOptions<JobOptions> options,
    ILogger<JobScheduler> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(5);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.Enabled)
        {
            logger.LogInformation("Background jobs are turned off (Jobs:Enabled).");
            return;
        }

        using var timer = new PeriodicTimer(Interval);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                try
                {
                    await using var scope = scopes.CreateAsyncScope();
                    await scope.ServiceProvider.GetRequiredService<IJobService>().RunDueAsync(stoppingToken);
                }
                catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
                {
                    // For example the database being unreachable: try again on the next tick.
                    logger.LogError(exception, "The job scheduler could not complete a check.");
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }
}
