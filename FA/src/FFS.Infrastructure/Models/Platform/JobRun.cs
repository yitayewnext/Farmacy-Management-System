namespace FFS.Infrastructure.Models.Platform;

/// <summary>
/// One run of a background job for one period. The unique (Job, Period) pair is what stops a job
/// running twice for the same day, including when several API instances share the database.
/// </summary>
public sealed class JobRun : EntityBase
{
    public string Job { get; set; } = string.Empty;
    public string Period { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public int Attempts { get; set; } = 1;
    public DateTimeOffset StartedAt { get; set; }
    public DateTimeOffset? FinishedAt { get; set; }
    public string Detail { get; set; } = string.Empty;
}
