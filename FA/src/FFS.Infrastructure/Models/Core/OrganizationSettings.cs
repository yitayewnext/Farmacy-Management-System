namespace FFS.Infrastructure.Models.Core;

public sealed class OrganizationSettings : AuditableEntity
{
    public static readonly Guid SingletonId = Guid.Parse("8f0f0f2e-6b0a-4b0a-9d7a-2f6a7c1e0001");

    public OrganizationSettings() => Id = SingletonId;

    public string LegalName { get; set; } = string.Empty;
    public string TradingName { get; set; } = string.Empty;
    public string Tin { get; set; } = string.Empty;
    public string LicenseNumber { get; set; } = string.Empty;
    public DateOnly? LicenseExpiresAt { get; set; }
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public decimal VatRate { get; set; } = 15m;
    public string Currency { get; set; } = "Br";
    public string Rounding { get; set; } = "none";
    public string InvoicePrefix { get; set; } = "INV-";
    public int InvoiceNext { get; set; } = 1;
    public string ReceiptPrefix { get; set; } = "RCT-";
    public int ReceiptNext { get; set; } = 1;
    public string ReceiptFooter { get; set; } = string.Empty;
    public DateTimeOffset? LastBackupAt { get; set; }
}
