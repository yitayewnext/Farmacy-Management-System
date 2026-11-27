using FFS.Implementation.DTOs.Branches;
using FFS.Shared.Constants;
using FluentValidation;

namespace FFS.Implementation.Validators.Branches;

public sealed class CreateTransferRequestValidator : AbstractValidator<CreateTransferRequest>
{
    public CreateTransferRequestValidator()
    {
        RuleFor(x => x.ToBranchId).NotEmpty();
        RuleFor(x => x.Carrier).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Note).MaximumLength(500);
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Add at least one medicine to the transfer.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.MedicineId).NotEmpty();
            line.RuleFor(x => x.Quantity).GreaterThan(0);
        });
    }
}

public sealed class DeclineTransferRequestValidator : AbstractValidator<DeclineTransferRequest>
{
    public DeclineTransferRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().MaximumLength(500);
    }
}

public sealed class CreateRequisitionRequestValidator : AbstractValidator<CreateRequisitionRequest>
{
    public CreateRequisitionRequestValidator()
    {
        RuleFor(x => x.Urgency)
            .NotEmpty()
            .Must(RequisitionUrgencies.IsValid)
            .WithMessage("Choose Routine or Urgent.");
        RuleFor(x => x.Note).MaximumLength(500);
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Add at least one medicine to the requisition.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.MedicineId).NotEmpty();
            line.RuleFor(x => x.Quantity).GreaterThan(0);
        });
    }
}

public sealed class RequisitionDecisionRequestValidator : AbstractValidator<RequisitionDecisionRequest>
{
    public RequisitionDecisionRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().MaximumLength(500);
    }
}
