namespace FFS.Shared.Constants;

public static class JobStatuses
{
    public const string Running = "running";
    public const string Succeeded = "succeeded";
    public const string Failed = "failed";
}

public static class JobNames
{
    public const string AlertScan = "alert-scan";
    public const string Backup = "backup";
    public const string Retention = "retention";
    public const string DailySummary = "daily-summary";
    public const string WeeklyReport = "weekly-report";
    public static readonly IReadOnlyList<string> All = [AlertScan, Backup, Retention, DailySummary, WeeklyReport];
}
