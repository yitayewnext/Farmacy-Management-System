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

    /// <summary>Goods receipts recorded against a purchase order.</summary>
    public int OrderDeliveries { get; set; }

    /// <summary>Of <see cref="OrderDeliveries"/>, those received on or before the order's expected date.</summary>
    public int OnTimeDeliveries { get; set; }
    public string Notes { get; set; } = string.Empty;
    public bool IsArchived { get; set; }

    public ICollection<SupplierCatalogEntry> Catalog { get; set; } = [];

    public decimal CreditAvailable => Math.Max(CreditLimit - CreditUsed, 0m);

    /// <summary>Goods received on credit raise what we owe the supplier.</summary>
    public void RecordPurchase(decimal amount) =>
        CreditUsed = Math.Round(CreditUsed + Math.Max(amount, 0m), 2);

    /// <summary>Payments and credited returns reduce what we owe; the balance never goes negative.</summary>
    public void RecordSettlement(decimal amount) =>
        CreditUsed = Math.Max(Math.Round(CreditUsed - Math.Max(amount, 0m), 2), 0m);

    public void RecordOrderDelivery(bool onTime)
    {
        OrderDeliveries++;
        if (onTime) OnTimeDeliveries++;
        OnTimeRate = Math.Round(OnTimeDeliveries * 100m / OrderDeliveries, 2);
    }
}
