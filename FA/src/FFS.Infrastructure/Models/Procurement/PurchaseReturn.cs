using FFS.Shared.Exceptions;
using FFS.Infrastructure.Models.Inventory;
using FFS.Shared.Constants;

namespace FFS.Infrastructure.Models.Procurement;

public sealed class PurchaseReturn : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid SupplierId { get; set; }
    public Supplier Supplier { get; set; } = null!;
    public Guid MedicineId { get; set; }
    public Medicine Medicine { get; set; } = null!;
    public Guid BatchId { get; set; }
    public Batch Batch { get; set; } = null!;
    public string BatchNo { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public decimal UnitValue { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Status { get; set; } = "pending";
    public string CreditNote { get; set; } = string.Empty;
    public string Note { get; set; } = string.Empty;

    public void Credit(string? creditNote)
    {
        if (string.Equals(Status, PurchaseReturnStatuses.Credited, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainRuleException("This return has already been credited.");
        }

        if (string.Equals(Status, PurchaseReturnStatuses.Cancelled, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainRuleException("A cancelled return cannot be credited.");
        }

        Status = PurchaseReturnStatuses.Credited;
        CreditNote = creditNote?.Trim() ?? string.Empty;
    }

    /// <summary>Withdraws a return the supplier never collected; the caller puts the stock back on the batch.</summary>
    public void Cancel(string reason)
    {
        if (!string.Equals(Status, PurchaseReturnStatuses.Pending, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainRuleException("Only a pending return can be cancelled.");
        }

        Status = PurchaseReturnStatuses.Cancelled;
        Note = string.IsNullOrWhiteSpace(Note) ? $"Cancelled: {reason.Trim()}" : $"{Note} | Cancelled: {reason.Trim()}";
    }
}
