using FFS.Implementation.Interfaces.Jobs;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Constants;
using Microsoft.Extensions.Options;

namespace FFS.Implementation.Services.Jobs;

/// <summary>Writes the same JSON snapshot a super admin can download, and keeps the newest few.</summary>
public sealed class BackupJob(IBackupService backup, IOptions<JobOptions> options) : IScheduledJob
{
    private const string Prefix = "ffs-scheduled-";
    private readonly JobOptions _options = options.Value;

    public string Name => JobNames.Backup;
    public string Title => "Scheduled backup";
    public string Description => $"Saves a JSON snapshot on the server and keeps the newest {_options.BackupKeep}.";
    public bool Enabled => !string.IsNullOrWhiteSpace(_options.BackupDirectory);
    public TimeOnly DueAt => _options.RunAt;
    public string Period(DateOnly today) => today.ToString("yyyy-MM-dd");

    public async Task<string> RunAsync(CancellationToken cancellationToken)
    {
        var directory = Directory.CreateDirectory(
            Path.GetFullPath(_options.BackupDirectory, AppContext.BaseDirectory));
        var export = await backup.CreateAsync(cancellationToken);
        var path = Path.Combine(directory.FullName, $"{Prefix}{DateTime.UtcNow:yyyyMMdd-HHmmss}.json");

        // Write aside and rename, so a crash never leaves a half-written file that looks like a backup.
        var partial = path + ".partial";
        await File.WriteAllBytesAsync(partial, export.Content, cancellationToken);
        File.Move(partial, path, overwrite: true);

        var expired = directory.GetFiles($"{Prefix}*.json")
            .OrderByDescending(x => x.Name, StringComparer.Ordinal)
            .Skip(_options.BackupKeep)
            .ToList();
        expired.ForEach(x => x.Delete());

        return $"Saved {Path.GetFileName(path)} with {export.TotalRecords} records.";
    }
}
