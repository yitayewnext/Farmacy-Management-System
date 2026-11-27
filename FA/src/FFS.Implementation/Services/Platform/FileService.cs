using System.Security.Cryptography;
using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Common;
using FFS.Implementation.Interfaces.Platform;
using FFS.Infrastructure.Models.Platform;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Platform;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Storage;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Platform;

public sealed class FileService(
    IStoredFileRepository files,
    IStaffLookup staff,
    ICurrentUserService currentUser,
    IAuditWriter audit,
    IFileStorage storage,
    StorageOptions options,
    IClock clock,
    IUnitOfWork unitOfWork) : IFileService
{
    private static readonly IReadOnlyDictionary<string, string> AllowedTypes =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["application/pdf"] = ".pdf",
            ["image/jpeg"] = ".jpg",
            ["image/png"] = ".png",
            ["image/webp"] = ".webp"
        };

    public async Task<StoredFileDto> UploadAsync(
        string fileName,
        string contentType,
        long length,
        Stream content,
        CancellationToken cancellationToken)
    {
        var name = Path.GetFileName(fileName?.Trim() ?? string.Empty);
        if (string.IsNullOrWhiteSpace(name))
        {
            throw new ValidationAppException("file", "Choose a file to upload.");
        }

        if (name.Length > 260)
        {
            throw new ValidationAppException("file", "The file name is too long.");
        }

        var type = (contentType ?? string.Empty).Split(';')[0].Trim().ToLowerInvariant();
        if (!AllowedTypes.TryGetValue(type, out var extension))
        {
            throw new ValidationAppException(
                "file",
                "Only PDF, JPEG, PNG and WebP files can be uploaded.");
        }

        if (length <= 0)
        {
            throw new ValidationAppException("file", "The uploaded file is empty.");
        }

        var maxBytes = options.MaxFileBytes > 0 ? options.MaxFileBytes : StorageOptions.DefaultMaxFileBytes;
        if (length > maxBytes)
        {
            throw new ValidationAppException(
                "file",
                $"The file is too large. The limit is {maxBytes / (1024 * 1024)} MB.");
        }

        await using var buffer = new MemoryStream((int)Math.Min(length, maxBytes));
        var chunk = new byte[81920];
        long total = 0;
        int read;
        while ((read = await content.ReadAsync(chunk, cancellationToken)) > 0)
        {
            total += read;
            if (total > maxBytes)
            {
                throw new ValidationAppException(
                    "file",
                    $"The file is too large. The limit is {maxBytes / (1024 * 1024)} MB.");
            }

            buffer.Write(chunk, 0, read);
        }

        if (total == 0)
        {
            throw new ValidationAppException("file", "The uploaded file is empty.");
        }

        var bytes = buffer.ToArray();
        var sha256 = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();

        buffer.Position = 0;
        var storagePath = await storage.SaveAsync(buffer, extension, cancellationToken);

        var file = new StoredFile
        {
            FileName = name,
            ContentType = type,
            SizeBytes = total,
            StoragePath = storagePath,
            Sha256 = sha256,
            UploadedByUserId = currentUser.RequireUserId(),
            UploadedAt = clock.UtcNow
        };

        files.Add(file);
        audit.Write("File uploaded", "StoredFile", file.Id.ToString(),
            $"{name} ({total} bytes) uploaded and stored securely.",
            AuditCategories.Facility);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Map(file, currentUser.Name ?? string.Empty);
    }

    public async Task<PagedResult<StoredFileDto>> ListAsync(
        PageRequest page,
        string? search,
        CancellationToken cancellationToken)
    {
        var (items, total) = await files.ListAsync(
            search,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var users = await staff.NamesAsync(
            items.Select(x => x.UploadedByUserId).Distinct().ToList(),
            cancellationToken);

        return PagedResult<StoredFileDto>.From(
            items.Select(file => Map(file, users.GetValueOrDefault(file.UploadedByUserId, string.Empty)))
                .ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<FileDownloadDto> DownloadAsync(Guid id, CancellationToken cancellationToken)
    {
        var file = await files.FindAsync(id, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The file was not found.");

        Stream content;
        try
        {
            content = await storage.OpenReadAsync(file.StoragePath, cancellationToken);
        }
        catch (FileNotFoundException)
        {
            throw new AppNotFoundException("The stored file is missing from disk.");
        }

        var uploaders = await staff.NamesAsync([file.UploadedByUserId], cancellationToken);

        return new FileDownloadDto
        {
            File = Map(file, uploaders.GetValueOrDefault(file.UploadedByUserId, string.Empty)),
            Content = content
        };
    }

    public async Task DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        var file = await files.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The file was not found.");

        var userId = currentUser.RequireUserId();
        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) && file.UploadedByUserId != userId)
        {
            throw new ForbiddenAppException("Only the uploader or a super admin can delete this file.");
        }

        await storage.DeleteAsync(file.StoragePath, cancellationToken);

        files.Remove(file);
        audit.Write("File deleted", "StoredFile", file.Id.ToString(),
            $"{file.FileName} was removed from document storage.",
            AuditCategories.Facility,
            AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
    }

    private static StoredFileDto Map(StoredFile file, string uploaderName) => new()
    {
        Id = file.Id,
        FileName = file.FileName,
        ContentType = file.ContentType,
        SizeBytes = file.SizeBytes,
        Sha256 = file.Sha256,
        UploadedAt = file.UploadedAt,
        UploadedByName = uploaderName
    };
}
