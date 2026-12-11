using FFS.Infrastructure.Models.Billing;
using FFS.Infrastructure.Models;
using FFS.Shared.Exceptions;
using FFS.Infrastructure.Models.Core;
using FFS.Infrastructure.Models.Dispensing;
using FFS.Infrastructure.Models.Inventory;
using FFS.Infrastructure.Models.Procurement;
using FFS.Shared.Constants;
using FluentAssertions;

namespace FFS.UnitTests;

public sealed class DomainInvariantTests
{
    private static readonly DateOnly Today = new(2026, 11, 25);
    private static readonly DateTimeOffset Now = new(2026, 11, 25, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Invoice_allocates_discount_and_recalculates_tax_in_cents()
    {
        var invoice = new Invoice { Subtotal = 10m, TaxRate = 15m, Tax = 1.5m };
        invoice.Lines.Add(new InvoiceLine { Quantity = 1, UnitPrice = 5m, LineTotal = 5m });
        invoice.Lines.Add(new InvoiceLine { Quantity = 1, UnitPrice = 5m, LineTotal = 5m });
        invoice.ApplyDiscount(0.67m, "Approved price adjustment");
        invoice.ApplyCoverage(null);
        invoice.Lines.Sum(line => line.LineTotal).Should().Be(9.33m);
        invoice.Tax.Should().Be(1.40m);
        invoice.PatientDue.Should().Be(10.73m);
    }

    [Fact]
    public void Claim_submit_requires_draft_and_stamps_time()
    {
        var claim = new Claim { Claimed = 100m };

        claim.Submit(Now);

        claim.Status.Should().Be(ClaimStatuses.Submitted);
        claim.SubmittedAt.Should().Be(Now);
        claim.Invoking(x => x.Submit(Now))
            .Should().Throw<DomainRuleException>()
            .WithMessage("Only draft claims can be submitted.");
    }

    [Fact]
    public void Claim_approve_caps_at_claimed_and_flags_partial()
    {
        var partial = new Claim { Claimed = 100m, Status = ClaimStatuses.Submitted };
        partial.Approve(40m).Should().Be(40m);
        partial.Status.Should().Be(ClaimStatuses.PartiallyApproved);

        var full = new Claim { Claimed = 100m, Status = ClaimStatuses.InReview };
        full.Approve(500m).Should().Be(100m);
        full.Status.Should().Be(ClaimStatuses.Approved);
    }

    [Fact]
    public void Claim_approve_rejects_non_positive_amount()
    {
        var claim = new Claim { Claimed = 100m, Status = ClaimStatuses.Submitted };

        claim.Invoking(x => x.Approve(0m))
            .Should().Throw<DomainValidationException>()
            .Which.Errors.Should().ContainSingle()
            .Which.Should().Be(new FFS.Shared.Api.ApiError("amount", "The approved amount must be greater than zero."));
    }

    [Fact]
    public void Claim_settle_only_from_approved_states()
    {
        var draft = new Claim { Claimed = 10m };
        draft.Invoking(x => x.Settle(Now))
            .Should().Throw<DomainRuleException>()
            .WithMessage("Only approved claims can be settled.");

        var claim = new Claim { Claimed = 10m, Status = ClaimStatuses.PartiallyApproved };
        claim.Settle(Now);
        claim.Status.Should().Be(ClaimStatuses.Paid);
        claim.SettledAt.Should().Be(Now);
        claim.Due.Should().Be(10m);
    }

    [Fact]
    public void Invoice_coverage_splits_total_between_payer_and_patient()
    {
        var invoice = new Invoice { Subtotal = 100m, TaxRate = 15m, Tax = 15m };

        invoice.ApplyCoverage(20m);

        invoice.Coverage.Should().Be(23m);
        invoice.PatientDue.Should().Be(92m);
    }

    [Fact]
    public void Policy_limit_caps_coverage_and_the_patient_pays_the_rest()
    {
        var policy = new Policy { AnnualLimit = 100m, UsedAmount = 90m };
        var invoice = new Invoice { Subtotal = 100m, TaxRate = 15m, Tax = 15m };
        invoice.ApplyCoverage(80m);
        invoice.Coverage.Should().Be(92m);

        invoice.CapCoverage(policy.RemainingLimit!.Value);
        policy.Consume(invoice.Coverage);

        invoice.Coverage.Should().Be(10m);
        invoice.PatientDue.Should().Be(105m);
        policy.UsedAmount.Should().Be(100m);
        policy.RemainingLimit.Should().Be(0m);

        policy.Release(10m);
        policy.UsedAmount.Should().Be(90m);
        new Policy { AnnualLimit = 0m }.RemainingLimit.Should().BeNull();
    }

    [Fact]
    public void Invoice_refund_reduces_paid_and_cannot_exceed_it()
    {
        var invoice = new Invoice { Subtotal = 100m, TaxRate = 15m, Tax = 15m };
        invoice.ApplyCoverage(null);
        invoice.RecordPatientPayment(50m);

        var act = () => invoice.RecordPatientRefund(60m);
        act.Should().Throw<Exception>();

        invoice.RecordPatientRefund(50m).Should().Be(50m);
        invoice.Paid.Should().Be(0m);
    }

    [Fact]
    public void Invoice_with_fully_refunded_receipts_can_be_voided()
    {
        var invoice = new Invoice { Subtotal = 100m, TaxRate = 15m, Tax = 15m };
        invoice.ApplyCoverage(null);
        invoice.RecordPatientPayment(115m);
        invoice.PaymentAllocations.Add(new PaymentAllocation { Amount = 115m });
        invoice.RecordPatientRefund(115m);
        invoice.PaymentAllocations.Add(new PaymentAllocation { Amount = -115m });

        invoice.Void(Now, "Refunded");

        invoice.VoidedAt.Should().Be(Now);
    }

    [Fact]
    public void Invoice_without_payer_bills_the_patient_in_full()
    {
        var invoice = new Invoice { Subtotal = 50m, TaxRate = 15m, Tax = 7.5m };

        invoice.ApplyCoverage(null);

        invoice.Coverage.Should().Be(0m);
        invoice.PatientDue.Should().Be(57.5m);
    }

    [Fact]
    public void Invoice_payment_cannot_exceed_outstanding_balance()
    {
        var invoice = new Invoice { PatientDue = 40m };

        invoice.Invoking(x => x.RecordPatientPayment(41m))
            .Should().Throw<DomainValidationException>()
            .Which.Errors.Should().ContainSingle()
            .Which.Message.Should().Be("The remaining balance on this invoice is 40.");

        invoice.RecordPatientPayment(40m).Should().Be(40m);
        invoice.OutstandingBalance.Should().Be(0m);
    }

    [Fact]
    public void Invoice_on_account_rejects_direct_payments()
    {
        var invoice = new Invoice { PatientDue = 10m, OnAccount = true };

        invoice.Invoking(x => x.RecordPatientPayment(5m))
            .Should().Throw<DomainRuleException>()
            .WithMessage("This invoice is on account — record the payment against the customer account.");
    }

    [Fact]
    public void Invoice_void_blocks_recorded_payments_and_active_claims()
    {
        var paid = new Invoice { Paid = 5m };
        paid.Invoking(x => x.Void(Now, "mistake"))
            .Should().Throw<DomainRuleException>()
            .WithMessage("Payments are recorded against this invoice — refund the receipt before voiding.");

        var claimed = new Invoice();
        claimed.Claims.Add(new Claim { Number = "CLM-1", Status = ClaimStatuses.Submitted, Claimed = 10m });
        claimed.Invoking(x => x.Void(Now, "mistake"))
            .Should().Throw<DomainRuleException>()
            .WithMessage("Claim CLM-1 is submitted — void after it is rejected.");

        var draft = new Invoice();
        draft.Claims.Add(new Claim { Number = "CLM-2", Status = ClaimStatuses.Draft });
        draft.Void(Now, "  duplicate  ");
        draft.VoidedAt.Should().Be(Now);
        draft.VoidReason.Should().Be("duplicate");
    }

    [Fact]
    public void Invoice_allocates_stock_first_expiry_first()
    {
        var medicine = new Medicine { Generic = "Paracetamol", Strength = "500 mg", UnitPrice = 2m };
        var early = new Batch
        {
            MedicineId = medicine.Id,
            Expiry = Today.AddDays(30),
            QuantityOnHand = 3
        };
        var late = new Batch
        {
            MedicineId = medicine.Id,
            Expiry = Today.AddDays(300),
            QuantityOnHand = 10
        };
        var invoice = new Invoice { TaxRate = 0m };

        invoice.AllocateFromStock([(medicine, 5)], [early, late]);

        invoice.StockAllocations.Select(x => x.Quantity).Should().Equal(3, 2);
        early.QuantityOnHand.Should().Be(0);
        late.QuantityOnHand.Should().Be(8);
        invoice.Subtotal.Should().Be(10m);
    }

    [Fact]
    public void Invoice_requires_enough_stock_to_bill()
    {
        var medicine = new Medicine { Generic = "Amoxicillin", Strength = "250 mg", UnitPrice = 3m };
        var batch = new Batch { MedicineId = medicine.Id, QuantityOnHand = 1 };
        var invoice = new Invoice();

        invoice.Invoking(x => x.AllocateFromStock([(medicine, 2)], [batch]))
            .Should().Throw<DomainRuleException>()
            .WithMessage("Not enough Amoxicillin 250 mg in stock to bill 2 unit(s).");
    }

    [Fact]
    public void Account_charge_respects_credit_limit()
    {
        var account = new CustomerAccount { CreditLimit = 0m };
        account.Invoking(x => x.ChargeOnAccount(10m))
            .Should().Throw<DomainRuleException>()
            .WithMessage("This customer account has no credit limit.");

        account.CreditLimit = 50m;
        account.Balance = 40m;
        account.Invoking(x => x.ChargeOnAccount(20m))
            .Should().Throw<DomainRuleException>()
            .WithMessage("The charge exceeds the customer's available credit.");

        account.ChargeOnAccount(10m);
        account.Balance.Should().Be(50m);
    }

    [Fact]
    public void Account_payment_reduces_balance_and_carries_unapplied_credit()
    {
        var account = new CustomerAccount { Balance = 60m, OpeningBalance = 0m };

        account.ApplyAccountPayment(100m, 40m);

        account.Balance.Should().Be(0m);
        account.OpeningBalance.Should().Be(-40m);
    }

    [Fact]
    public void Prescription_dispense_aggregates_duplicates_and_tracks_status()
    {
        var medicine = new Medicine { Generic = "Ibuprofen" };
        var prescription = new Prescription();
        prescription.Lines.Add(new PrescriptionLine
        {
            MedicineId = medicine.Id,
            Medicine = medicine,
            Quantity = 5
        });

        var requests = prescription.ValidateDispense(
            [(medicine.Id, 2), (medicine.Id, 1)]);
        requests[medicine.Id].Should().Be(3);

        prescription.ApplyDispense(requests);
        prescription.Status.Should().Be(PrescriptionStatuses.Partial);

        prescription.ApplyDispense(prescription.ValidateDispense([(medicine.Id, 2)]));
        prescription.Status.Should().Be(PrescriptionStatuses.Dispensed);
        prescription.Invoking(x => x.EnsureDispensable())
            .Should().Throw<DomainRuleException>()
            .WithMessage("This prescription is already fully dispensed.");
    }

    [Fact]
    public void Prescription_rejects_over_dispense_and_unknown_medicines()
    {
        var medicine = new Medicine { Generic = "Metformin" };
        var prescription = new Prescription();
        prescription.Lines.Add(new PrescriptionLine
        {
            MedicineId = medicine.Id,
            Medicine = medicine,
            Quantity = 2
        });

        prescription.Invoking(x => x.ValidateDispense([(medicine.Id, 3)]))
            .Should().Throw<DomainRuleException>()
            .WithMessage("Metformin only has 2 unit(s) left to dispense.");

        prescription.Invoking(x => x.ValidateDispense([(Guid.NewGuid(), 1)]))
            .Should().Throw<DomainValidationException>()
            .Which.Errors.Should().ContainSingle()
            .Which.Message.Should().Be("Every dispensed medicine must appear on the prescription.");
    }

    [Fact]
    public void Shift_close_sets_totals_and_variance_once()
    {
        var shift = new StaffShift
        {
            OpenedAt = Now.AddHours(-8),
            OpeningFloat = 100m,
            Note = "morning"
        };

        shift.Close(Now, cash: 250m, card: 40m, mobile: 10m, payouts: 20m, countedCash: 335m, note: " ");

        shift.ClosedAt.Should().Be(Now);
        shift.ExpectedCash.Should().Be(330m);
        shift.Variance.Should().Be(5m);
        shift.Note.Should().Be("morning");
        shift.Invoking(x => x.Close(Now, 0m, 0m, 0m, 0m, 0m, null))
            .Should().Throw<DomainConflictException>()
            .WithMessage("This shift is already closed.");
    }

    [Fact]
    public void Purchase_order_receipt_cannot_exceed_ordered_quantity()
    {
        var medicine = new Medicine();
        var order = new PurchaseOrder { Status = PurchaseOrderStatuses.Sent };
        order.Lines.Add(new PurchaseOrderLine
        {
            MedicineId = medicine.Id,
            OrderedQty = 5
        });

        order.RecordReceipt(medicine.Id, 3);
        order.Lines.Single().ReceivedQty.Should().Be(3);
        order.Invoking(x => x.RecordReceipt(medicine.Id, 3))
            .Should().Throw<DomainRuleException>()
            .WithMessage("Only 2 unit(s) remain on the purchase order for one of the lines.");

        order.Invoking(x => x.RecordReceipt(Guid.NewGuid(), 1))
            .Should().Throw<DomainValidationException>()
            .Which.Errors.Should().ContainSingle()
            .Which.Message.Should().Be("Every received medicine must belong to the purchase order.");
    }

    [Fact]
    public void Policy_verify_renews_expired_cover()
    {
        var expired = new Policy { ValidUntil = Today.AddDays(-1) };

        expired.Verify(Today, Now).Should().BeTrue();
        expired.ValidUntil.Should().Be(Today.AddDays(365));
        expired.Status.Should().Be("Verified");
        expired.VerifiedAt.Should().Be(Now);

        var current = new Policy { ValidUntil = Today.AddDays(30) };
        current.Verify(Today, Now).Should().BeFalse();
        current.ValidUntil.Should().Be(Today.AddDays(30));
    }
}
