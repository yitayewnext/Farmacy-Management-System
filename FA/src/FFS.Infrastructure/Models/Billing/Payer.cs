namespace FFS.Infrastructure.Models.Billing;

public sealed class Payer : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public string ContactPerson { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public decimal DefaultCopay { get; set; }
    public int SettlementDays { get; set; }
    public string Notes { get; set; } = string.Empty;
    public bool IsArchived { get; set; }
}
