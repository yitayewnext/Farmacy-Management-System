namespace FFS.Implementation.DTOs.Platform;

public sealed class BackupSectionDto
{
    public string Label { get; init; } = string.Empty;
    public int Count { get; init; }
    public IReadOnlyList<object> Records { get; init; } = [];
}

public sealed class BackupSnapshotDto
{
    public const string AppName = "FFS Admin";

    /// <summary>
    /// 2 = one section per table with every column, which is what restore needs. Version 1 files left out
    /// some tables. Raise this when a column is removed or changes meaning.
    /// </summary>
    public const int CurrentVersion = 2;

    public string App { get; init; } = AppName;
    public int Version { get; init; } = CurrentVersion;
    public DateTimeOffset ExportedAt { get; init; }
    public object? Pharmacy { get; init; }
    public object? Finance { get; init; }
    public IReadOnlyList<BackupSectionDto> Sections { get; init; } = [];
    public int TotalRecords { get; init; }
}

public sealed class BackupSectionCountDto
{
    public string Label { get; init; } = string.Empty;
    public int Count { get; init; }
}

public sealed class BackupPreviewDto
{
    public DateTimeOffset? LastBackupAt { get; init; }
    public int TotalRecords { get; init; }
    public IReadOnlyList<BackupSectionCountDto> Sections { get; init; } = [];
}

public sealed class RestoreResultDto
{
    public DateTimeOffset BackupTakenAt { get; init; }
    public int TotalRecords { get; init; }
    /// <summary>Accounts that need an invitation, because backups never contain passwords.</summary>
    public int StaffToInvite { get; init; }
    /// <summary>Uploaded files the records point to. Their content is not in the backup.</summary>
    public int FilesToCopy { get; init; }
}

public sealed class BackupExportDto
{
    public string FileName { get; init; } = string.Empty;
    public string ContentType { get; init; } = "application/json";
    public byte[] Content { get; init; } = [];
    public int TotalRecords { get; init; }
}
