namespace FFS.Infrastructure.Models.Platform;

/// <summary>
/// The stored history of one alert: when it was first raised and when it stopped being true.
/// The inbox itself is computed live; this is how the daily email knows what is new.
/// </summary>
public sealed class Notification : EntityBase
{
    public string Key { get; set; } = string.Empty;
    public string Kind { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Detail { get; set; } = string.Empty;
    public string Severity { get; set; } = "info";
    public Guid? BranchId { get; set; }
    public DateTimeOffset RaisedAt { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }
}
