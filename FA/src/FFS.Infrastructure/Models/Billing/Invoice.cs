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
    /// Applies payer coverage. <paramref name="copayPercent"/> is the share of the total the payer covers
    /// (shown in the UI as "Payer coverage %"); the patient owes the remainder. Null means no payer.
    /// </summary>
    public void ApplyCoverage(decimal? copayPercent, string rounding = RoundingModes.None)
    {
        var total = MoneyMath.Round(Subtotal + Tax);
        Coverage = copayPercent is null
            ? 0m
            : MoneyMath.Round(total * copayPercent.Value / 100m);
        PatientDue = MoneyMath.Round(total - Coverage, rounding);
    }

    /// <summary>Limits payer coverage (e.g. to a policy's remaining annual limit); the patient pays the rest.</summary>
    public void CapCoverage(decimal maximum, string rounding = RoundingModes.None)
    {
        var cap = Math.Max(MoneyMath.Round(maximum), 0m);
        if (Coverage <= cap) return;

        var total = MoneyMath.Round(Subtotal + Tax);
        Coverage = cap;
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

    /// <summary>Reverses a patient receipt previously recorded against this invoice.</summary>
    public decimal RecordPatientRefund(decimal amount)
    {
        if (VoidedAt is not null)
        {
            throw new DomainRuleException("Void invoices cannot be refunded.");
        }

        var rounded = MoneyMath.Round(amount);
        if (rounded <= 0)
        {
            throw new DomainValidationException("amount", "The refund must be greater than zero.");
        }

        if (rounded > Paid)
        {
            throw new DomainValidationException("amount", $"Only {Paid} has been paid on this invoice.");
        }

        Paid = MoneyMath.Round(Paid - rounded);
        return rounded;
    }

    /// <summary>
    /// Takes back <paramref name="quantity"/> units of one batch sold on this invoice and credits their
    /// (discounted, taxed) value. Only fully paid counter sales without a payer or account qualify.
    /// The invoice totals shrink by the credited value so sales reports reflect the return.
    /// </summary>
    public (decimal Net, decimal Tax, decimal Refund) RecordReturn(Guid medicineId, Guid batchId, int quantity)
    {
        if (VoidedAt is not null)
        {
            throw new DomainRuleException("Void invoices cannot take returns.");
        }

        if (DispenseId is not null)
        {
            throw new DomainRuleException("Use the prescription return workflow for dispensing invoices.");
        }

        if (OnAccount || PayerId is not null || Coverage > 0)
        {
            throw new DomainRuleException(
                "Returns on insured or on-account invoices are not supported — void the invoice instead.");
        }

        if (Paid <= 0 || OutstandingBalance > 0)
        {
            throw new DomainRuleException("Settle the invoice in full before returning items against it.");
        }

        if (quantity <= 0)
        {
            throw new DomainValidationException("quantity", "Quantity must be greater than zero.");
        }

        var allocations = StockAllocations
            .Where(x => x.MedicineId == medicineId && x.BatchId == batchId && !x.Restored)
            .ToList();
        var returnable = allocations.Sum(x => x.Quantity - x.ReturnedQuantity);
        if (quantity > returnable)
        {
            throw new DomainValidationException(
                "quantity",
                $"Only {returnable} unit(s) from this batch can still be returned.");
        }

        var lines = Lines.Where(x => x.MedicineId == medicineId).ToList();
        var soldQuantity = lines.Sum(x => x.Quantity);
        if (soldQuantity <= 0)
        {
            throw new DomainRuleException("This medicine is not on the invoice.");
        }

        var net = MoneyMath.Round(lines.Sum(x => x.LineTotal) * quantity / soldQuantity);
        var tax = MoneyMath.TaxOn(net, TaxRate);
        var refund = Math.Min(MoneyMath.Round(net + tax), Paid);

        var remaining = quantity;
        foreach (var allocation in allocations)
        {
            var take = Math.Min(allocation.Quantity - allocation.ReturnedQuantity, remaining);
            allocation.ReturnedQuantity += take;
            remaining -= take;
            if (remaining == 0) break;
        }

        Subtotal = Math.Max(MoneyMath.Round(Subtotal - net), 0m);
        Tax = Math.Max(MoneyMath.Round(Tax - tax), 0m);
        PatientDue = Math.Max(MoneyMath.Round(PatientDue - refund), 0m);
        Paid = MoneyMath.Round(Paid - refund);
        return (net, tax, refund);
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

        // Refunded receipts leave a matching negative allocation, so only a net positive amount blocks voiding.
        if (Paid > 0 || PaymentAllocations.Sum(allocation => allocation.Amount) > 0)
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
                // Units already returned were handled (restocked, quarantined or destroyed) by the return.
                batch.QuantityOnHand += allocation.Quantity - allocation.ReturnedQuantity;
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
