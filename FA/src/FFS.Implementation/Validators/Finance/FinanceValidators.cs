using FFS.Implementation.DTOs.Finance;
using FFS.Shared.Constants;
using FluentValidation;

namespace FFS.Implementation.Validators.Finance;

public sealed class ExpenseRequestValidator : AbstractValidator<ExpenseRequest>
{
    public ExpenseRequestValidator()
    {
        RuleFor(x => x.Category)
            .NotEmpty()
            .Must(ExpenseCategories.IsValid)
            .WithMessage("Choose a supported expense category.");
        RuleFor(x => x.Method)
            .NotEmpty()
            .Must(ExpenseMethods.IsValid)
            .WithMessage("Choose a supported expense method.");
        RuleFor(x => x.Vendor).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Description).MaximumLength(400);
        RuleFor(x => x.Amount).GreaterThan(0m);
        RuleFor(x => x.Reference).MaximumLength(80);
        RuleFor(x => x.Note).MaximumLength(1000);
    }
}

public sealed class SupplierPaymentRequestValidator : AbstractValidator<SupplierPaymentRequest>
{
    public SupplierPaymentRequestValidator()
    {
        RuleFor(x => x.Amount).GreaterThan(0m);
        RuleFor(x => x.Method)
            .NotEmpty()
            .Must(SupplierPaymentMethods.IsValid)
            .WithMessage("Choose a supported supplier payment method.");
        RuleFor(x => x.Reference).MaximumLength(80);
        RuleFor(x => x.Note).MaximumLength(1000);
    }
}

public sealed class CloseDayRequestValidator : AbstractValidator<CloseDayRequest>
{
    public CloseDayRequestValidator()
    {
        RuleFor(x => x.CountedCash).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.Notes).MaximumLength(1000);
    }
}

public sealed class ReopenDayRequestValidator : AbstractValidator<ReopenDayRequest>
{
    public ReopenDayRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().MaximumLength(1000);
    }
}
