using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Core;
using FFS.Implementation.Interfaces.Platform;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Platform;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Platform;

public sealed class BackupService(
    IWorkspaceBackupQuery backup,
    ISettingsRepository settingsStore,
    IUnitOfWork unitOfWork,
    ICurrentUserService currentUser,
    IAuditWriter audit,
    IClock clock) : IBackupService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        ReferenceHandler = ReferenceHandler.IgnoreCycles
    };

    public async Task<BackupPreviewDto> PreviewAsync(CancellationToken cancellationToken)
    {
        EnsureSuperAdmin();

        var settings = await settingsStore.FindAsync(cancellationToken: cancellationToken);

        var sections = await backup.CountsAsync(cancellationToken);

        return new BackupPreviewDto
        {
            LastBackupAt = settings?.LastBackupAt,
            TotalRecords = sections.Sum(section => section.Count),
            Sections = sections.Select(section => new BackupSectionCountDto
            {
                Label = section.Label,
                Count = section.Count
            }).ToList()
        };
    }

    public async Task<BackupExportDto> ExportAsync(CancellationToken cancellationToken)
    {
        EnsureSuperAdmin();

        var settings = await settingsStore.FindAsync(tracking: true, cancellationToken)
            ?? throw new AppNotFoundException(
                "The workspace has not been initialised. Run the first-time setup first.");
        var exportedAt = clock.UtcNow;
        var sections = await backup.SectionsAsync(cancellationToken);

        var snapshot = new BackupSnapshotDto
        {
            ExportedAt = exportedAt,
            Pharmacy = new
            {
                settings.LegalName,
                settings.TradingName,
                settings.Tin,
                settings.LicenseNumber,
                settings.LicenseExpiresAt,
                settings.Phone,
                settings.Email,
                settings.Address
            },
            Finance = new
            {
                settings.VatRate,
                settings.Currency,
                settings.Rounding,
                settings.InvoicePrefix,
                settings.InvoiceNext,
                settings.ReceiptPrefix,
                settings.ReceiptNext,
                settings.ReceiptFooter
            },
            Sections = sections
                .Select(section => new BackupSectionDto
                {
                    Label = section.Label,
                    Count = section.Records.Count,
                    Records = section.Records
                })
                .ToList(),
            TotalRecords = sections.Sum(section => section.Records.Count)
        };

        var json = JsonSerializer.Serialize(snapshot, JsonOptions);

        settings.LastBackupAt = exportedAt;
        audit.Write("Backup exported", "Workspace", settings.Id.ToString(),
            $"Full data backup exported with {snapshot.TotalRecords} records.",
            AuditCategories.Settings,
            AuditSeverities.Info,
            "backup");
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return new BackupExportDto
        {
            FileName = $"ffs-backup-{exportedAt.UtcDateTime:yyyy-MM-dd-HHmm}.json",
            ContentType = "application/json",
            Content = Encoding.UTF8.GetBytes(json),
            TotalRecords = snapshot.TotalRecords
        };
    }

    private void EnsureSuperAdmin()
    {
        if (!currentUser.IsInRole(SystemRoles.SuperAdmin))
        {
            throw new ForbiddenAppException("Only a super admin can export a full workspace backup.");
        }
    }

}
