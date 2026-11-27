namespace FFS.Shared.Time;

public interface IClock
{
    DateTimeOffset UtcNow { get; }
    DateTime LocalNow { get; }
    DateOnly Today { get; }
}

public sealed class SystemClock : IClock
{
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
    public DateTime LocalNow => DateTime.Now;
    public DateOnly Today => DateOnly.FromDateTime(DateTime.Now);
}
