namespace FFS.Shared.Storage;

public sealed class StorageOptions
{
    public const string SectionName = "Storage";
    public const long DefaultMaxFileBytes = 10 * 1024 * 1024;

    public string RootPath { get; set; } = string.Empty;
    public long MaxFileBytes { get; set; } = DefaultMaxFileBytes;
}

public interface IFileStorage
{
    Task<string> SaveAsync(Stream content, string extension, CancellationToken cancellationToken);

    Task<Stream> OpenReadAsync(string storagePath, CancellationToken cancellationToken);

    Task<bool> DeleteAsync(string storagePath, CancellationToken cancellationToken);
}
