using System.Text.RegularExpressions;
using FFS.Shared.Storage;

namespace FFS.Infrastructure.Storage;

public sealed partial class LocalFileStorage(StorageOptions options) : IFileStorage
{
    private readonly string root = ResolveRoot(options.RootPath);

    public async Task<string> SaveAsync(
        Stream content,
        string extension,
        CancellationToken cancellationToken)
    {
        var safeExtension = NormalizeExtension(extension);
        var folder = DateTime.UtcNow.ToString("yyyy/MM");
        var directory = Path.Combine(root, folder);
        Directory.CreateDirectory(directory);

        var relativePath = Path.Combine(folder, $"{Guid.NewGuid():N}{safeExtension}")
            .Replace('\\', '/');
        var fullPath = Path.Combine(root, relativePath);

        await using var output = new FileStream(
            fullPath,
            FileMode.CreateNew,
            FileAccess.Write,
            FileShare.None,
            bufferSize: 81920,
            useAsync: true);
        await content.CopyToAsync(output, cancellationToken);
        await output.FlushAsync(cancellationToken);

        return relativePath;
    }

    public Task<Stream> OpenReadAsync(string storagePath, CancellationToken cancellationToken)
    {
        var fullPath = Resolve(storagePath);
        if (!File.Exists(fullPath))
        {
            throw new FileNotFoundException("The stored file is missing from disk.", fullPath);
        }

        Stream stream = new FileStream(
            fullPath,
            FileMode.Open,
            FileAccess.Read,
            FileShare.Read,
            bufferSize: 81920,
            useAsync: true);
        return Task.FromResult(stream);
    }

    public Task<bool> DeleteAsync(string storagePath, CancellationToken cancellationToken)
    {
        var fullPath = Resolve(storagePath);
        if (!File.Exists(fullPath))
        {
            return Task.FromResult(false);
        }

        File.Delete(fullPath);
        return Task.FromResult(true);
    }

    private string Resolve(string storagePath)
    {
        var normalized = storagePath.Replace('\\', '/').TrimStart('/');
        var fullPath = Path.GetFullPath(Path.Combine(root, normalized));
        var rootPath = Path.GetFullPath(root);

        if (!fullPath.StartsWith(rootPath, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("The stored file path is outside the storage root.");
        }

        return fullPath;
    }

    private static string ResolveRoot(string configured)
    {
        var root = string.IsNullOrWhiteSpace(configured)
            ? Path.Combine(AppContext.BaseDirectory, "App_Data", "uploads")
            : configured;

        return Path.IsPathRooted(root)
            ? Path.GetFullPath(root)
            : Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, root));
    }

    private static string NormalizeExtension(string extension)
    {
        var value = extension.StartsWith('.') ? extension : $".{extension}";
        if (!ExtensionPattern().IsMatch(value))
        {
            throw new ArgumentException("The file extension is not valid.", nameof(extension));
        }

        return value.ToLowerInvariant();
    }

    [GeneratedRegex("^\\.[a-z0-9]{1,10}$", RegexOptions.IgnoreCase)]
    private static partial Regex ExtensionPattern();
}
