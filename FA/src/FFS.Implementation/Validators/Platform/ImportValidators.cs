using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Validators.Dispensing;
using FFS.Implementation.Validators.Inventory;
using FluentValidation;

namespace FFS.Implementation.Validators.Platform;

public abstract class ImportRequestValidator<TRequest, TRow> : AbstractValidator<TRequest>
    where TRequest : IImportRequest<TRow>
{
    public const int MaxRows = 500;

    protected ImportRequestValidator(IValidator<TRow> row)
    {
        RuleFor(x => x.Rows).Cascade(CascadeMode.Stop)
            .NotNull()
            .Must(rows => rows.Count is > 0 and <= MaxRows)
            .WithMessage($"Include between 1 and {MaxRows} rows.");
        RuleForEach(x => x.Rows)
            .NotNull()
            .SetValidator(row)
            .When(x => x.Rows is { Count: > 0 and <= MaxRows });
    }
}

public sealed class MedicineImportRequestValidator()
    : ImportRequestValidator<MedicineImportRequest, DTOs.Inventory.MedicineRequest>(new MedicineImportRowValidator());

/// <summary>A SKU is how a repeated upload is recognised, so imported medicines must have one.</summary>
internal sealed class MedicineImportRowValidator : AbstractValidator<DTOs.Inventory.MedicineRequest>
{
    public MedicineImportRowValidator()
    {
        Include(new MedicineRequestValidator());
        RuleFor(x => x.Sku).NotEmpty();
    }
}

public sealed class BatchImportRequestValidator()
    : ImportRequestValidator<BatchImportRequest, BatchImportRow>(new BatchImportRowValidator());

public sealed class PatientImportRequestValidator()
    : ImportRequestValidator<PatientImportRequest, DTOs.Dispensing.PatientRequest>(new PatientRequestValidator());

internal sealed class BatchImportRowValidator : AbstractValidator<BatchImportRow>
{
    public BatchImportRowValidator()
    {
        RuleFor(x => x.Sku).NotEmpty().MaximumLength(40);
        RuleFor(x => x.BatchNo).NotEmpty().MaximumLength(80);
        RuleFor(x => x.Expiry).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.UnitCost).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.Location).MaximumLength(40);
    }
}
