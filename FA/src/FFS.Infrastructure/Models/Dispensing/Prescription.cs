using FFS.Shared.Exceptions;
using FFS.Infrastructure.Models.Inventory;
using FFS.Shared.Constants;

namespace FFS.Infrastructure.Models.Dispensing;

public sealed class Prescription : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid PatientId { get; set; }
    public Patient Patient { get; set; } = null!;
    public Guid DoctorId { get; set; }
    public Doctor Doctor { get; set; } = null!;
    public Guid BranchId { get; set; }
    public DateOnly IssuedAt { get; set; }
    public string? UploadedFile { get; set; }
    public Guid? AttachmentId { get; set; }
    public string Status { get; set; } = "pending";
    public string Note { get; set; } = string.Empty;
    public Guid? VerifiedByUserId { get; set; }
    public DateTimeOffset? VerifiedAt { get; set; }

    public ICollection<PrescriptionLine> Lines { get; set; } = [];

    public void Verify(Guid userId, DateTimeOffset at)
    {
        if (!string.Equals(Status, PrescriptionStatuses.Pending, StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(Status, PrescriptionStatuses.Partial, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainRuleException("This prescription can no longer be verified.");
        }

        VerifiedByUserId = userId;
        VerifiedAt = at;
    }

    public void Cancel()
    {
        if (string.Equals(Status, PrescriptionStatuses.Cancelled, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainRuleException("This prescription is already cancelled.");
        }

        if (string.Equals(Status, PrescriptionStatuses.Dispensed, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainRuleException("Fully dispensed prescriptions cannot be cancelled.");
        }

        Status = PrescriptionStatuses.Cancelled;
    }

    public void EnsureDispensable()
    {
        if (string.Equals(Status, PrescriptionStatuses.Cancelled, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainRuleException("Cancelled prescriptions cannot be dispensed.");
        }

        if (string.Equals(Status, PrescriptionStatuses.Dispensed, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainRuleException("This prescription is already fully dispensed.");
        }
    }

    public IReadOnlyDictionary<Guid, int> ValidateDispense(
        IReadOnlyList<(Guid MedicineId, int Quantity)> requested)
    {
        var requests = new Dictionary<Guid, int>();
        foreach (var (medicineId, quantity) in requested)
        {
            if (quantity <= 0)
            {
                throw new DomainValidationException("lines", "Every quantity must be greater than zero.");
            }

            var line = Lines.FirstOrDefault(x => x.MedicineId == medicineId)
                ?? throw new DomainValidationException(
                    "lines",
                    "Every dispensed medicine must appear on the prescription.");

            var remaining = line.Quantity - line.DispensedQty;
            if (quantity > remaining)
            {
                throw new DomainRuleException(
                    $"{line.Medicine?.Generic ?? "The medicine"} only has {remaining} unit(s) left to dispense.");
            }

            requests[medicineId] = requests.GetValueOrDefault(medicineId) + quantity;
        }

        return requests;
    }

    public void ApplyDispense(IReadOnlyDictionary<Guid, int> requests)
    {
        foreach (var line in Lines.Where(x => requests.ContainsKey(x.MedicineId)))
        {
            line.DispensedQty += requests[line.MedicineId];
        }

        Status = Lines.All(x => x.DispensedQty >= x.Quantity)
            ? PrescriptionStatuses.Dispensed
            : PrescriptionStatuses.Partial;
    }
}
