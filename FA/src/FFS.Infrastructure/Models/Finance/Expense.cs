namespace FFS.Infrastructure.Models.Finance;

public sealed class Expense : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid BranchId { get; set; }
    public DateOnly Date { get; set; }
    public string Category { get; set; } = string.Empty;
    public string Vendor { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public string Method { get; set; } = string.Empty;
    public string Reference { get; set; } = string.Empty;
    public Guid RecordedByUserId { get; set; }
    public string Note { get; set; } = string.Empty;
}
