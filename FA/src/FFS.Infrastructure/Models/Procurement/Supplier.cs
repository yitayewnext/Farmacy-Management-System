namespace FFS.Infrastructure.Models.Procurement;

public sealed class Supplier : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string ContactPerson { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string Tin { get; set; } = string.Empty;
    public string Licence { get; set; } = string.Empty;
    public string Terms { get; set; } = string.Empty;
    public decimal CreditLimit { get; set; }
    public decimal CreditUsed { get; set; }
    public string PaymentMethod { get; set; } = string.Empty;
    public string BankAccount { get; set; } = string.Empty;
    public string Status { get; set; } = "active";
    public int LeadTimeDays { get; set; }
    public decimal OnTimeRate { get; set; }
    public string Notes { get; set; } = string.Empty;
    public bool IsArchived { get; set; }

    public ICollection<SupplierCatalogEntry> Catalog { get; set; } = [];
}
