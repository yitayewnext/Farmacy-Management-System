using FFS.Implementation.DTOs.Dispensing;
using FFS.Shared.Constants;
using FluentValidation;

namespace FFS.Implementation.Validators.Dispensing;

public sealed class DoctorRequestValidator : AbstractValidator<DoctorRequest>
{
    public DoctorRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Specialty).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Licence).MaximumLength(80);
        RuleFor(x => x.Clinic).MaximumLength(200);
        RuleFor(x => x.Phone).MaximumLength(40);
    }
}

public sealed class PatientRequestValidator : AbstractValidator<PatientRequest>
{
    public PatientRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Age).InclusiveBetween(0, 130);
        RuleFor(x => x.Sex)
            .Must(sex =>
                string.Equals(sex, "Male", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(sex, "Female", StringComparison.OrdinalIgnoreCase))
            .WithMessage("Choose Female or Male.");
        RuleFor(x => x.Phone).MaximumLength(40);
        RuleFor(x => x.Notes).MaximumLength(500);
        RuleForEach(x => x.Allergies).MaximumLength(120);
        RuleForEach(x => x.Conditions).MaximumLength(120);
    }
}

public sealed class CreatePrescriptionRequestValidator : AbstractValidator<CreatePrescriptionRequest>
{
    public CreatePrescriptionRequestValidator()
    {
        RuleFor(x => x.PatientId).NotEmpty();
        RuleFor(x => x.DoctorId).NotEmpty();
        RuleFor(x => x.IssuedAt).NotEmpty();
        RuleFor(x => x.UploadedFile).MaximumLength(260);
        RuleFor(x => x.Note).MaximumLength(500);
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Add at least one medicine to the prescription.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.MedicineId).NotEmpty();
            line.RuleFor(x => x.Quantity).GreaterThan(0);
            line.RuleFor(x => x.Instruction).MaximumLength(240);
        });
    }
}

public sealed class CreateDispenseRequestValidator : AbstractValidator<CreateDispenseRequest>
{
    public CreateDispenseRequestValidator()
    {
        RuleFor(x => x.PrescriptionId).NotEmpty();
        RuleFor(x => x.Note).MaximumLength(500);
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Select at least one medicine to dispense.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.MedicineId).NotEmpty();
            line.RuleFor(x => x.Quantity).GreaterThan(0);
        });
    }
}

public sealed class CreateDispenseReturnRequestValidator : AbstractValidator<CreateDispenseReturnRequest>
{
    public CreateDispenseReturnRequestValidator()
    {
        RuleFor(x => x.PatientId).NotEmpty();
        RuleFor(x => x.MedicineId).NotEmpty();
        RuleFor(x => x.BatchId).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.Reason)
            .NotEmpty()
            .Must(DispenseReturnReasons.IsValid)
            .WithMessage("Choose a supported return reason.");
        RuleFor(x => x.Disposition)
            .NotEmpty()
            .Must(ReturnDispositions.IsValid)
            .WithMessage("Choose Restock, Quarantine or Destroy.");
        RuleFor(x => x.RefundMethod)
            .NotEmpty()
            .Must(RefundMethods.IsValid)
            .WithMessage("Choose Cash, Original payment or Store credit.");
        RuleFor(x => x.Note).MaximumLength(500);
    }
}
