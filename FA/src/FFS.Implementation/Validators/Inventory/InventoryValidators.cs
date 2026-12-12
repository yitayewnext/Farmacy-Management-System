using FFS.Implementation.DTOs.Inventory;
using FFS.Shared.Constants;
using FluentValidation;

namespace FFS.Implementation.Validators.Inventory;

public sealed class MedicineRequestValidator : AbstractValidator<MedicineRequest>
{
    public MedicineRequestValidator()
    {
        RuleFor(x => x.Generic).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Brand).MaximumLength(200);
        RuleFor(x => x.Form)
            .NotEmpty()
            .Must(DosageForms.IsValid)
            .WithMessage("Choose a supported dosage form.");
        RuleFor(x => x.Strength).MaximumLength(80);
        RuleFor(x => x.Category).MaximumLength(120);
        RuleFor(x => x.Schedule)
            .NotEmpty()
            .Must(DrugSchedules.IsValid)
            .WithMessage("Choose Rx or OTC.");
        RuleFor(x => x.ControlledSchedule)
            .Must(value => string.IsNullOrWhiteSpace(value) || ControlledSchedules.IsValid(value))
            .WithMessage("Choose a valid controlled schedule or leave it empty.");
        RuleFor(x => x.Sku).MaximumLength(40);
        RuleFor(x => x.Barcode).MaximumLength(80);
        RuleFor(x => x.ReorderMin).GreaterThanOrEqualTo(0);
        RuleFor(x => x.ReorderMax).GreaterThanOrEqualTo(0);
        RuleFor(x => x.ReorderMax)
            .GreaterThanOrEqualTo(x => x.ReorderMin)
            .WithMessage("The maximum reorder level must be at least the minimum.");
        RuleFor(x => x.UnitsPerPack).InclusiveBetween(1, 10000);
        RuleFor(x => x.PacksPerBox).InclusiveBetween(1, 10000);
        RuleFor(x => x.UnitPrice).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.CostPrice).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.LeadTimeDays).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Shelf).MaximumLength(40);
        RuleFor(x => x.Storage).MaximumLength(80);
    }
}

public sealed class CreateMedicineRequestValidator : AbstractValidator<CreateMedicineRequest>
{
    public CreateMedicineRequestValidator()
    {
        Include(new MedicineRequestValidator());

        When(x => x.OpeningStock is not null, () =>
        {
            RuleFor(x => x.OpeningStock!.BatchNo).NotEmpty().MaximumLength(80);
            RuleFor(x => x.OpeningStock!.Quantity).GreaterThan(0);
            RuleFor(x => x.OpeningStock!.UnitCost).GreaterThanOrEqualTo(0m);
            RuleFor(x => x.OpeningStock!.Location).MaximumLength(40);
        });
    }
}

public sealed class CreateBatchRequestValidator : AbstractValidator<CreateBatchRequest>
{
    public CreateBatchRequestValidator()
    {
        RuleFor(x => x.MedicineId).NotEmpty();
        RuleFor(x => x.BatchNo).NotEmpty().MaximumLength(80);
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.UnitCost).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.Location).MaximumLength(40);
        RuleFor(x => x.Note).MaximumLength(500);
    }
}

public sealed class CreateAdjustmentRequestValidator : AbstractValidator<CreateAdjustmentRequest>
{
    public CreateAdjustmentRequestValidator()
    {
        RuleFor(x => x.MedicineId).NotEmpty();
        RuleFor(x => x.BatchId).NotEmpty().WithMessage("Choose the batch being adjusted.");
        RuleFor(x => x.Reason)
            .NotEmpty()
            .Must(AdjustmentReasons.IsValid)
            .WithMessage("Choose a supported adjustment reason.");
        RuleFor(x => x.QuantityDelta).NotEqual(0);
        RuleFor(x => x.Note).MaximumLength(500);
    }
}

public sealed class UpdateBatchRequestValidator : AbstractValidator<UpdateBatchRequest>
{
    public UpdateBatchRequestValidator()
    {
        RuleFor(x => x.Expiry).NotEmpty();
        RuleFor(x => x.UnitCost).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.Location).MaximumLength(40);
        RuleFor(x => x.Reason).NotEmpty().MaximumLength(500);
    }
}
