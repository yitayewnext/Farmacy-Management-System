using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Auth;
using FFS.Implementation.Interfaces.Core;
using FFS.Infrastructure.Models.Core;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Auth;
using FFS.Implementation.DTOs.Core;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;

namespace FFS.Implementation.Services.Core;

public sealed class SettingsService(
    ISettingsRepository settingsRepository,
    IDocumentSequenceRepository sequences,
    IUserAccountRepository users,
    IUserPreferenceRepository preferenceStore,
    IAuthService auth,
    IAuditWriter audit,
    IUnitOfWork unitOfWork) : ISettingsService
{
    public async Task<OrganizationSettingsDto> GetAsync(CancellationToken cancellationToken)
    {
        var settings = await settingsRepository.FindAsync(cancellationToken: cancellationToken);

        return settings is null ? Defaults() : await MapWithCurrentNumbersAsync(settings, cancellationToken);
    }

    public async Task<OrganizationSettingsDto> UpdatePharmacyAsync(
        UpdatePharmacyRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.LegalName))
        {
            throw new ValidationAppException("legalName", "The legal name is required.");
        }

        var settings = await LoadOrCreateAsync(cancellationToken);

        settings.LegalName = request.LegalName.Trim();
        settings.TradingName = request.TradingName.Trim();
        settings.Tin = request.Tin.Trim();
        settings.LicenseNumber = request.LicenseNumber.Trim();
        settings.LicenseExpiresAt = request.LicenseExpiresAt;
        settings.Phone = request.Phone.Trim();
        settings.Email = request.Email.Trim();
        settings.Address = request.Address.Trim();

        audit.Write("Pharmacy profile updated", "OrganizationSettings", settings.Id.ToString(),
            "Legal details for the pharmacy were updated.",
            AuditCategories.Settings, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await MapWithCurrentNumbersAsync(settings, cancellationToken);
    }

    public async Task<OrganizationSettingsDto> UpdateFinanceAsync(
        UpdateFinanceRequest request,
        CancellationToken cancellationToken)
    {
        if (request.VatRate is < 0m or > 100m)
        {
            throw new ValidationAppException("vatRate", "VAT must be between 0 and 100.");
        }

        if (!RoundingModes.IsValid(request.Rounding))
        {
            throw new ValidationAppException(
                "rounding",
                $"Choose one of: {string.Join(", ", RoundingModes.All)}.");
        }

        if (request.InvoiceNext < 1 || request.ReceiptNext < 1)
        {
            throw new ValidationAppException(
                "invoiceNext",
                "Invoice and receipt counters must start at 1 or higher.");
        }

        var settings = await LoadOrCreateAsync(cancellationToken);
        var invoice = await sequences.FindByNameAsync(DocumentDefaults.Invoice, cancellationToken);
        var receipt = await sequences.FindByNameAsync(DocumentDefaults.Receipt, cancellationToken);
        var invoiceNext = Math.Max(settings.InvoiceNext, invoice?.NextNumber ?? 1);
        var receiptNext = Math.Max(settings.ReceiptNext, receipt?.NextNumber ?? 1);
        if (request.InvoiceNext < invoiceNext)
        {
            throw new ValidationAppException("invoiceNext", $"The next invoice number is {invoiceNext} or higher.");
        }
        if (request.ReceiptNext < receiptNext)
        {
            throw new ValidationAppException("receiptNext", $"The next receipt number is {receiptNext} or higher.");
        }

        settings.VatRate = request.VatRate;
        settings.Currency = string.IsNullOrWhiteSpace(request.Currency)
            ? AppDefaults.Currency
            : request.Currency.Trim();
        settings.Rounding = request.Rounding.Trim().ToLowerInvariant();
        settings.InvoicePrefix = request.InvoicePrefix.Trim();
        settings.InvoiceNext = request.InvoiceNext;
        settings.ReceiptPrefix = request.ReceiptPrefix.Trim();
        settings.ReceiptNext = request.ReceiptNext;
        settings.ReceiptFooter = request.ReceiptFooter.Trim();
        ConfigureSequence(invoice, DocumentDefaults.Invoice, settings.InvoicePrefix, settings.InvoiceNext);
        ConfigureSequence(receipt, DocumentDefaults.Receipt, settings.ReceiptPrefix, settings.ReceiptNext);

        audit.Write("Finance settings updated", "OrganizationSettings", settings.Id.ToString(),
            $"VAT {settings.VatRate}%, {settings.Currency}, rounding {settings.Rounding}.",
            AuditCategories.Settings, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Map(settings);
    }

    private void ConfigureSequence(DocumentSequence? sequence, string name, string prefix, int next)
    {
        if (sequence is null)
        {
            sequences.Add(new DocumentSequence { Name = name, Prefix = prefix, NextNumber = next });
        }
        else
        {
            sequence.Prefix = prefix;
            sequence.NextNumber = next;
        }
    }

    private async Task<OrganizationSettingsDto> MapWithCurrentNumbersAsync(
        OrganizationSettings settings, CancellationToken cancellationToken)
    {
        var invoice = await sequences.FindByNameAsync(DocumentDefaults.Invoice, cancellationToken);
        var receipt = await sequences.FindByNameAsync(DocumentDefaults.Receipt, cancellationToken);
        return Map(settings, invoice?.NextNumber, receipt?.NextNumber);
    }

    public async Task<NotificationPreferencesDto> GetPreferencesAsync(
        Guid userId,
        CancellationToken cancellationToken)
    {
        var preferences = await preferenceStore.FindAsync(userId, cancellationToken: cancellationToken);

        var user = await users.FindByIdAsync(userId, cancellationToken: cancellationToken);
        var passwordChangedAt = user?.PasswordChangedAt;

        return preferences is null
            ? new NotificationPreferencesDto
            {
                LowStock = true,
                Expiry = true,
                Transfers = true,
                Claims = true,
                Requisitions = false,
                DailySummary = true,
                WeeklyReport = false,
                SessionTimeoutMinutes = AppDefaults.SessionTimeoutMinutes,
                LastPasswordChangeAt = passwordChangedAt
            }
            : Map(preferences, passwordChangedAt);
    }

    public async Task<NotificationPreferencesDto> UpdatePreferencesAsync(
        Guid userId,
        UpdatePreferencesRequest request,
        CancellationToken cancellationToken)
    {
        if (request.SessionTimeoutMinutes is < 5 or > 480)
        {
            throw new ValidationAppException(
                "sessionTimeoutMinutes",
                "Choose a session timeout between 5 and 480 minutes.");
        }

        var user = await ServiceHelpers.LoadUserAsync(users, userId, cancellationToken);

        var preferences = await preferenceStore.FindAsync(userId, tracking: true, cancellationToken);

        if (preferences is null)
        {
            preferences = new UserPreference { UserId = userId };
            preferenceStore.Add(preferences);
        }

        preferences.LowStock = request.LowStock;
        preferences.Expiry = request.Expiry;
        preferences.Transfers = request.Transfers;
        preferences.Claims = request.Claims;
        preferences.Requisitions = request.Requisitions;
        preferences.DailySummary = request.DailySummary;
        preferences.WeeklyReport = request.WeeklyReport;
        preferences.SessionTimeoutMinutes = request.SessionTimeoutMinutes;
        preferences.LastPasswordChangeAt = user.PasswordChangedAt;

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Map(preferences, user.PasswordChangedAt);
    }

    public async Task<UserProfileDto> UpdateProfileAsync(
        Guid userId,
        UpdateMyProfileRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            throw new ValidationAppException("name", "Your name is required.");
        }

        var user = await users.FindByIdAsync(userId, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("Your account was not found.");

        var email = request.Email.Trim().ToLowerInvariant();
        if (await users.EmailExistsAsync(email, userId, cancellationToken))
        {
            throw new ConflictAppException("Another staff account already uses this email.");
        }

        user.Name = request.Name.Trim();
        user.Email = email;
        user.Phone = request.Phone.Trim();

        audit.Write("Profile updated", "User", user.Id.ToString(),
            $"{user.Name} updated their contact details.",
            AuditCategories.Access, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await auth.GetProfileAsync(userId, cancellationToken);
    }

    private async Task<OrganizationSettings> LoadOrCreateAsync(CancellationToken cancellationToken)
    {
        var settings = await settingsRepository.FindAsync(tracking: true, cancellationToken);
        if (settings is not null)
        {
            return settings;
        }

        settings = new OrganizationSettings
        {
            VatRate = AppDefaults.VatRate,
            Currency = AppDefaults.Currency,
            Rounding = AppDefaults.Rounding,
            ReceiptFooter = AppDefaults.ReceiptFooter
        };
        settingsRepository.Add(settings);
        return settings;
    }

    private static OrganizationSettingsDto Defaults() => new()
    {
        Pharmacy = new PharmacyProfileDto(),
        Finance = new FinanceSettingsDto
        {
            VatRate = AppDefaults.VatRate,
            Currency = AppDefaults.Currency,
            Rounding = AppDefaults.Rounding,
            InvoicePrefix = "INV-",
            InvoiceNext = 1,
            ReceiptPrefix = "RCT-",
            ReceiptNext = 1,
            ReceiptFooter = AppDefaults.ReceiptFooter
        }
    };

    private static OrganizationSettingsDto Map(
        OrganizationSettings settings, int? invoiceNext = null, int? receiptNext = null) => new()
    {
        Pharmacy = new PharmacyProfileDto
        {
            LegalName = settings.LegalName,
            TradingName = settings.TradingName,
            Tin = settings.Tin,
            LicenseNumber = settings.LicenseNumber,
            LicenseExpiresAt = settings.LicenseExpiresAt,
            Phone = settings.Phone,
            Email = settings.Email,
            Address = settings.Address
        },
        Finance = new FinanceSettingsDto
        {
            VatRate = settings.VatRate,
            Currency = settings.Currency,
            Rounding = settings.Rounding,
            InvoicePrefix = settings.InvoicePrefix,
            InvoiceNext = Math.Max(settings.InvoiceNext, invoiceNext ?? 1),
            ReceiptPrefix = settings.ReceiptPrefix,
            ReceiptNext = Math.Max(settings.ReceiptNext, receiptNext ?? 1),
            ReceiptFooter = settings.ReceiptFooter
        },
        LastBackupAt = settings.LastBackupAt
    };

    private static NotificationPreferencesDto Map(
        UserPreference preferences,
        DateOnly? passwordChangedAt) => new()
    {
        LowStock = preferences.LowStock,
        Expiry = preferences.Expiry,
        Transfers = preferences.Transfers,
        Claims = preferences.Claims,
        Requisitions = preferences.Requisitions,
        DailySummary = preferences.DailySummary,
        WeeklyReport = preferences.WeeklyReport,
        SessionTimeoutMinutes = preferences.SessionTimeoutMinutes,
        LastPasswordChangeAt = passwordChangedAt
    };
}
