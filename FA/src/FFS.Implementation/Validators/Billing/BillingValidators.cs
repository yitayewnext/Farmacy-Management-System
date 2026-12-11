using FFS.Implementation.DTOs.Billing;
using FFS.Shared.Constants;
using FluentValidation;

namespace FFS.Implementation.Validators.Billing;

public sealed class PayerRequestValidator : AbstractValidator<PayerRequest>
{
    public PayerRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Type).NotEmpty().MaximumLength(40);
        RuleFor(x => x.ContactPerson).MaximumLength(200);
        RuleFor(x => x.Phone).MaximumLength(40);
        RuleFor(x => x.Email).EmailAddress().MaximumLength(256).When(x => !string.IsNullOrEmpty(x.Email));
        RuleFor(x => x.DefaultCopay).InclusiveBetween(0m, 100m);
        RuleFor(x => x.SettlementDays).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Notes).MaximumLength(1000);
    }
}

public sealed class PolicyRequestValidator : AbstractValidator<PolicyRequest>
{
    public PolicyRequestValidator()
    {
        RuleFor(x => x.CustomerId).NotEmpty();
        RuleFor(x => x.PayerId).NotEmpty();
        RuleFor(x => x.Plan).NotEmpty().MaximumLength(120);
        RuleFor(x => x.MemberId).NotEmpty().MaximumLength(60);
        RuleFor(x => x.Copay).InclusiveBetween(0m, 100m);
        RuleFor(x => x.AnnualLimit).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.ValidUntil).NotEmpty();
        RuleFor(x => x.Note).MaximumLength(1000);
    }
}

public sealed class ApproveClaimRequestValidator : AbstractValidator<ApproveClaimRequest>
{
    public ApproveClaimRequestValidator()
    {
        RuleFor(x => x.Amount).GreaterThan(0m);
    }
}

public sealed class CreateInvoiceRequestValidator : AbstractValidator<CreateInvoiceRequest>
{
    public CreateInvoiceRequestValidator()
    {
        RuleFor(x => x.WalkInName).MaximumLength(200);
        RuleFor(x => x.Note).MaximumLength(1000);
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Add at least one medicine to the invoice.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.MedicineId).NotEmpty();
            line.RuleFor(x => x.Quantity).GreaterThan(0);
        });
    }
}

public sealed class VoidInvoiceRequestValidator : AbstractValidator<VoidInvoiceRequest>
{
    public VoidInvoiceRequestValidator()
    {
        RuleFor(x => x.Reason).MaximumLength(1000);
    }
}

public sealed class RefundPaymentRequestValidator : AbstractValidator<RefundPaymentRequest>
{
    public RefundPaymentRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().MaximumLength(500);
    }
}

public sealed class CreateInvoiceReturnRequestValidator : AbstractValidator<CreateInvoiceReturnRequest>
{
    public CreateInvoiceReturnRequestValidator()
    {
        RuleFor(x => x.MedicineId).NotEmpty();
        RuleFor(x => x.BatchId).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.Reason)
            .Must(DispenseReturnReasons.IsValid)
            .WithMessage("Choose a supported return reason.");
        RuleFor(x => x.Disposition)
            .Must(ReturnDispositions.IsValid)
            .WithMessage("Choose Restock, Quarantine or Destroy.");
        RuleFor(x => x.Note).MaximumLength(1000);
    }
}

public sealed class RecordPaymentRequestValidator : AbstractValidator<RecordPaymentRequest>
{
    public RecordPaymentRequestValidator()
    {
        RuleFor(x => x.Amount).GreaterThan(0m);
        RuleFor(x => x.Method)
            .NotEmpty()
            .Must(PaymentMethods.IsValid)
            .WithMessage("Choose a supported payment method.");
        RuleFor(x => x.Note).MaximumLength(1000);
    }
}

public sealed class CustomerAccountRequestValidator : AbstractValidator<CustomerAccountRequest>
{
    public CustomerAccountRequestValidator()
    {
        RuleFor(x => x.Type)
            .Must(type =>
                string.Equals(type, "Corporate", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(type, "Regular patient", StringComparison.OrdinalIgnoreCase))
            .WithMessage("Choose Corporate or Regular patient.");
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Contact).MaximumLength(200);
        RuleFor(x => x.Phone).NotEmpty().MaximumLength(40);
        RuleFor(x => x.CreditLimit).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.TermsDays).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Notes).MaximumLength(1000);
    }
}

public sealed class ChronicMedicationRequestValidator : AbstractValidator<ChronicMedicationRequest>
{
    public ChronicMedicationRequestValidator()
    {
        RuleFor(x => x.MedicineId).NotEmpty();
        RuleFor(x => x.Dose).NotEmpty().MaximumLength(120);
        RuleFor(x => x.RefillEveryDays).GreaterThanOrEqualTo(7);
        RuleFor(x => x.NextRefill).NotEmpty();
        RuleFor(x => x.Note).MaximumLength(1000);
    }
}
