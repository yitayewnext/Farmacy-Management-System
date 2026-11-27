namespace FFS.Infrastructure.Models.Branches;

public sealed class StockTransfer : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid FromBranchId { get; set; }
    public Guid ToBranchId { get; set; }
    public string Status { get; set; } = "Requested";
    public Guid RequestedByUserId { get; set; }
    public Guid? ApprovedByUserId { get; set; }
    public string Carrier { get; set; } = string.Empty;
    public string Note { get; set; } = string.Empty;
    public DateTimeOffset? ApprovedAt { get; set; }
    public DateTimeOffset? DispatchedAt { get; set; }
    public DateTimeOffset? ReceivedAt { get; set; }
    public string DeclinedReason { get; set; } = string.Empty;
    public Guid? RequisitionId { get; set; }

    public ICollection<StockTransferLine> Lines { get; set; } = [];
}
