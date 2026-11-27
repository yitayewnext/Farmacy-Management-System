namespace FFS.Infrastructure.Models.Branches;

public sealed class Requisition : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid BranchId { get; set; }
    public string Status { get; set; } = "Pending";
    public Guid RequestedByUserId { get; set; }
    public string Urgency { get; set; } = "Routine";
    public string Note { get; set; } = string.Empty;
    public Guid? DecidedByUserId { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
    public string Reason { get; set; } = string.Empty;
    public Guid? FulfilledTransferId { get; set; }

    public ICollection<RequisitionLine> Lines { get; set; } = [];
}
