namespace FFS.Implementation.DTOs.Platform;

public sealed class BackupSectionDto
{
    public string Label { get; init; } = string.Empty;
    public int Count { get; init; }
    public IReadOnlyList<object> Records { get; init; } = [];
}

public sealed class BackupSnapshotDto
{
    public string App { get; init; } = "FFS Admin";
    public int Version { get; init; } = 1;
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

public sealed class BackupExportDto
{
    public string FileName { get; init; } = string.Empty;
    public string ContentType { get; init; } = "application/json";
    public byte[] Content { get; init; } = [];
    public int TotalRecords { get; init; }
}
