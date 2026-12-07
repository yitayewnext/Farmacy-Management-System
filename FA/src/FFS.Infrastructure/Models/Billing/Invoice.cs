using FFS.Shared.Exceptions;
using FFS.Infrastructure.Models.Inventory;
using FFS.Infrastructure.Models.Dispensing;
using FFS.Shared.Constants;
using FFS.Shared.Domain;

namespace FFS.Infrastructure.Models.Billing;

public sealed class Invoice : AuditableEntity
{
    public string Number { get; set; } = string.Empty;
    public Guid BranchId { get; set; }
    public Guid? DispenseId { get; set; }
    public Dispense? Dispense { get; set; }
    public Guid? CustomerId { get; set; }
    public CustomerAccount? Customer { get; set; }
    public string CustomerName { get; set; } = string.Empty;
    public Guid? PayerId { get; set; }
    public Payer? Payer { get; set; }
    public Guid? PolicyId { get; set; }
    public Policy? Policy { get; set; }
    public decimal Subtotal { get; set; }
    public decimal Discount { get; set; }
    public string DiscountReason { get; set; } = string.Empty;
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

    public void ApplyDiscount(decimal amount, string reason)
    {
        if (amount == 0m) return;
        if (amount != MoneyMath.Round(amount) || amount < 0m || amount > Subtotal)
        {
            throw new DomainValidationException("discount", "Enter a discount in cents between zero and the subtotal.");
        }

        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length > 500)
        {
            throw new DomainValidationException("discountReason", "Enter a discount reason up to 500 characters.");
        }

        var gross = Subtotal;
        var cumulative = 0m;
        var allocated = 0m;
        foreach (var line in Lines)
        {
            cumulative += line.LineTotal;
            var target = MoneyMath.Round(amount * (cumulative / gross));
            line.LineTotal -= target - allocated;
            allocated = target;
        }

        Discount = amount;
        DiscountReason = reason.Trim();
        Subtotal -= amount;
        Tax = MoneyMath.TaxOn(Subtotal, TaxRate);
    }

    /// <summary>
    /// Applies the patient share. A null copay means the invoice is not covered by a payer.
    /// </summary>
    public void ApplyCoverage(decimal? copayPercent, string rounding = RoundingModes.None)
    {
        var total = MoneyMath.Round(Subtotal + Tax);
        Coverage = copayPercent is null
            ? 0m
            : MoneyMath.Round(total * copayPercent.Value / 100m);
        PatientDue = MoneyMath.Round(total - Coverage, rounding);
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

        if (DispenseId is not null)
        {
            throw new DomainRuleException("Use the prescription return workflow for dispensing invoices.");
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
