using FFS.Shared.Exceptions;
using FFS.Shared.Constants;

namespace FFS.Infrastructure.Models.Procurement;

public sealed class PurchaseOrder : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid SupplierId { get; set; }
    public Supplier Supplier { get; set; } = null!;

    /// <summary>The branch (or warehouse) the goods are ordered for and delivered to.</summary>
    public Guid BranchId { get; set; }
    public string Status { get; set; } = "draft";
    public DateOnly ExpectedAt { get; set; }
    public string Note { get; set; } = string.Empty;
    public DateTimeOffset? CancelledAt { get; set; }
    public string CancelReason { get; set; } = string.Empty;

    public ICollection<PurchaseOrderLine> Lines { get; set; } = [];

    /// <summary>Only a draft may be edited; once sent the supplier holds a copy.</summary>
    public void EnsureEditable()
    {
        if (!string.Equals(Status, PurchaseOrderStatuses.Draft, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainRuleException("Only draft purchase orders can be edited.");
        }
    }

    public void Send()
    {
        if (!string.Equals(Status, PurchaseOrderStatuses.Draft, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainRuleException("Only draft purchase orders can be sent.");
        }

        Status = PurchaseOrderStatuses.Sent;
    }

    public void Cancel(DateTimeOffset at, string? reason)
    {
        if (Status is not (PurchaseOrderStatuses.Draft or PurchaseOrderStatuses.Sent))
        {
            throw new DomainRuleException(
                "Orders that are partially or fully received cannot be cancelled.");
        }

        Status = PurchaseOrderStatuses.Cancelled;
        CancelledAt = at;
        CancelReason = reason?.Trim() ?? string.Empty;
    }

    public PurchaseOrderLine LineFor(Guid medicineId) =>
        Lines.FirstOrDefault(x => x.MedicineId == medicineId)
        ?? throw new DomainValidationException(
            "lines",
            "Every received medicine must belong to the purchase order.");

    public void RecordReceipt(Guid medicineId, int quantity)
    {
        var line = LineFor(medicineId);
        var remaining = line.OrderedQty - line.ReceivedQty;
        if (quantity > remaining)
        {
            throw new DomainRuleException(
                $"Only {remaining} unit(s) remain on the purchase order for one of the lines.");
        }

        line.ReceivedQty += quantity;
    }

    public void MarkReceiptStatus() =>
        Status = Lines.All(x => x.ReceivedQty >= x.OrderedQty)
            ? PurchaseOrderStatuses.Received
            : PurchaseOrderStatuses.Partial;
}
