using FFS.Shared.Exceptions;
using FFS.Infrastructure.Models.Inventory;
using FFS.Shared.Constants;
using FFS.Shared.Domain;

namespace FFS.Infrastructure.Models.Billing;

public sealed class Invoice : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid BranchId { get; set; }
    public Guid? CustomerId { get; set; }
    public CustomerAccount? Customer { get; set; }
    public string CustomerName { get; set; } = string.Empty;
    public Guid? PayerId { get; set; }
    public Payer? Payer { get; set; }
    public Guid? PolicyId { get; set; }
    public Policy? Policy { get; set; }
    public decimal Subtotal { get; set; }
    public decimal TaxRate { get; set; }
    public decimal Tax { get; set; }
    public decimal Coverage { get; set; }
    public decimal PatientDue { get; set; }
    public decimal Paid { get; set; }
    public bool OnAccount { get; set; }
    public DateOnly IssuedAt { get; set; }
    public DateOnly DueAt { get; set; }
    public string Note { get; set; } = string.Empty;
    public DateTimeOffset? VoidedAt { get; set; }
    public string VoidReason { get; set; } = string.Empty;

    public decimal OutstandingBalance => Math.Max(MoneyMath.Round(PatientDue - Paid), 0m);

    public void AllocateFromStock(
        IReadOnlyList<(Medicine Medicine, int Quantity)> lines,
        IReadOnlyList<Batch> batches)
    {
        foreach (var (medicine, quantity) in lines)
        {
            var remaining = quantity;

            foreach (var batch in batches.Where(x => x.MedicineId == medicine.Id))
            {
                if (remaining <= 0)
                {
                    break;
                }

                var take = Math.Min(batch.QuantityOnHand, remaining);
                batch.QuantityOnHand -= take;
                remaining -= take;

                StockAllocations.Add(new InvoiceStockAllocation
                {
                    MedicineId = medicine.Id,
                    BatchId = batch.Id,
                    Quantity = take
                });
            }

            if (remaining > 0)
            {
                throw new DomainRuleException(
                    $"Not enough {medicine.Generic} {medicine.Strength} in stock to bill {quantity} unit(s).");
            }

            Lines.Add(new InvoiceLine
            {
                MedicineId = medicine.Id,
                Quantity = quantity,
                UnitPrice = medicine.UnitPrice,
                LineTotal = MoneyMath.Round(quantity * medicine.UnitPrice)
            });
        }

        Subtotal = MoneyMath.Round(Lines.Sum(x => x.LineTotal));
        Tax = MoneyMath.TaxOn(Subtotal, TaxRate);
    }

    /// <summary>
    /// Applies the patient share. A null copay means the invoice is not covered by a payer.
    /// </summary>
    public void ApplyCoverage(decimal? copayPercent)
    {
        var total = MoneyMath.Round(Subtotal + Tax);
        Coverage = copayPercent is null
            ? 0m
            : MoneyMath.Round(total * copayPercent.Value / 100m);
        PatientDue = MoneyMath.Round(total - Coverage);
    }

    public decimal RecordPatientPayment(decimal amount)
    {
        if (VoidedAt is not null)
        {
            throw new DomainRuleException("Void invoices cannot receive payments.");
        }

        if (OnAccount)
        {
            throw new DomainRuleException(
                "This invoice is on account — record the payment against the customer account.");
        }

        var balance = OutstandingBalance;
        var rounded = MoneyMath.Round(amount);
        if (rounded <= 0)
        {
            throw new DomainValidationException(
                "amount",
                "The amount must be greater than zero.");
        }

        if (rounded > balance)
        {
            throw new DomainValidationException(
                "amount",
                $"The remaining balance on this invoice is {balance}.");
        }

        Paid = MoneyMath.Round(Paid + rounded);
        return rounded;
    }

    public decimal ApplyAccountAllocation(decimal available)
    {
        var applied = MoneyMath.Round(Math.Min(available, OutstandingBalance));
        if (applied <= 0)
        {
            return 0m;
        }

        Paid = MoneyMath.Round(Paid + applied);
        return applied;
    }

    public void Void(DateTimeOffset at, string? reason)
    {
        if (VoidedAt is not null)
        {
            throw new DomainRuleException("This invoice is already void.");
        }

        if (Paid > 0 || PaymentAllocations.Count > 0)
        {
            throw new DomainRuleException(
                "Payments are recorded against this invoice — refund the receipt before voiding.");
        }

        var activeClaim = Claims.FirstOrDefault(claim =>
            !string.Equals(claim.Status, ClaimStatuses.Draft, StringComparison.OrdinalIgnoreCase));
        if (activeClaim is not null)
        {
            throw new DomainRuleException(
                $"Claim {activeClaim.Number} is {activeClaim.Status.ToLowerInvariant()} — void after it is rejected.");
        }

        VoidedAt = at;
        VoidReason = reason?.Trim() ?? string.Empty;
    }

    public int RestoreAllocatedStock(IReadOnlyDictionary<Guid, Batch> batches)
    {
        var restored = 0;
        foreach (var allocation in StockAllocations.Where(x => !x.Restored))
        {
            if (batches.TryGetValue(allocation.BatchId, out var batch))
            {
                batch.QuantityOnHand += allocation.Quantity;
            }

            allocation.Restored = true;
            restored++;
        }

        return restored;
    }

    public ICollection<InvoiceLine> Lines { get; set; } = [];
    public ICollection<InvoiceStockAllocation> StockAllocations { get; set; } = [];
    public ICollection<PaymentAllocation> PaymentAllocations { get; set; } = [];
    public ICollection<Claim> Claims { get; set; } = [];
}
