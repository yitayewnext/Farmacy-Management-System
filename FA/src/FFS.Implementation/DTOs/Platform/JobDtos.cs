namespace FFS.Implementation.DTOs.Platform;

public sealed class JobDto
{
    public string Name { get; init; } = string.Empty;
    public string Title { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public bool Enabled { get; init; }
    public string DueAt { get; init; } = string.Empty;

    /// <summary>running, succeeded or failed; null when the job has never run.</summary>
    public string? LastStatus { get; init; }
    public DateTimeOffset? LastStartedAt { get; init; }
    public DateTimeOffset? LastFinishedAt { get; init; }
    public string LastDetail { get; init; } = string.Empty;
}

public sealed class JobBoardDto
{
    public bool SchedulerEnabled { get; init; }
    public bool EmailEnabled { get; init; }
    public IReadOnlyList<JobDto> Jobs { get; init; } = [];
}
