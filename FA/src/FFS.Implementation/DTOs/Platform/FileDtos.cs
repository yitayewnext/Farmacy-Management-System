namespace FFS.Implementation.DTOs.Platform;

public sealed class StoredFileDto
{
    public Guid Id { get; init; }
    public string FileName { get; init; } = string.Empty;
    public string ContentType { get; init; } = string.Empty;
    public long SizeBytes { get; init; }
    public string Sha256 { get; init; } = string.Empty;
    public DateTimeOffset UploadedAt { get; init; }
    public string UploadedByName { get; init; } = string.Empty;
    public IReadOnlyList<string> PrescriptionNumbers { get; init; } = [];
}

public sealed class FileDownloadDto
{
    public StoredFileDto File { get; init; } = new();
    public Stream Content { get; init; } = Stream.Null;
}
