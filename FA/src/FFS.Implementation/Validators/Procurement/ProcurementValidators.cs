using FFS.Implementation.DTOs.Procurement;
using FFS.Shared.Constants;
using FluentValidation;

namespace FFS.Implementation.Validators.Procurement;

public sealed class SupplierRequestValidator : AbstractValidator<SupplierRequest>
{
    public SupplierRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.ContactPerson).MaximumLength(200);
        RuleFor(x => x.Phone).MaximumLength(40);
        RuleFor(x => x.Email).EmailAddress().MaximumLength(256).When(x => !string.IsNullOrEmpty(x.Email));
        RuleFor(x => x.Address).MaximumLength(400);
        RuleFor(x => x.Tin).MaximumLength(40);
        RuleFor(x => x.Licence).MaximumLength(80);
        RuleFor(x => x.Terms).MaximumLength(80);
        RuleFor(x => x.CreditLimit).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.PaymentMethod)
            .Must(SupplierPaymentMethods.IsValid)
            .When(x => !string.IsNullOrEmpty(x.PaymentMethod))
            .WithMessage("Choose a supported supplier payment method.");
        RuleFor(x => x.BankAccount).MaximumLength(120);
        RuleFor(x => x.Status)
            .NotEmpty()
            .Must(status => SupplierStatuses.All.Contains(status, StringComparer.OrdinalIgnoreCase))
            .WithMessage("Choose active or on-hold.");
        RuleFor(x => x.LeadTimeDays).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Notes).MaximumLength(500);
    }
}

public sealed class SetSupplierStatusRequestValidator : AbstractValidator<SetSupplierStatusRequest>
{
    public SetSupplierStatusRequestValidator()
    {
        RuleFor(x => x.Status)
            .NotEmpty()
            .Must(status => SupplierStatuses.All.Contains(status, StringComparer.OrdinalIgnoreCase))
            .WithMessage("Choose active or on-hold.");
    }
}

public sealed class CreatePurchaseOrderRequestValidator : AbstractValidator<CreatePurchaseOrderRequest>
{
    public CreatePurchaseOrderRequestValidator()
    {
        RuleFor(x => x.SupplierId).NotEmpty();
        RuleFor(x => x.Note).MaximumLength(500);
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Add at least one medicine to the order.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.MedicineId).NotEmpty();
            line.RuleFor(x => x.OrderedQty).GreaterThan(0);
            line.RuleFor(x => x.UnitCost).GreaterThanOrEqualTo(0m);
        });
    }
}

public sealed class CreateGoodsReceiptRequestValidator : AbstractValidator<CreateGoodsReceiptRequest>
{
    public CreateGoodsReceiptRequestValidator()
    {
        RuleFor(x => x.Note).MaximumLength(500);
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Add at least one received line.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.MedicineId).NotEmpty();
            line.RuleFor(x => x.BatchNo).NotEmpty().MaximumLength(80);
            line.RuleFor(x => x.Quantity).GreaterThan(0);
            line.RuleFor(x => x.UnitCost).GreaterThanOrEqualTo(0m);
            line.RuleFor(x => x.Shelf).MaximumLength(120);
        });
    }
}

public sealed class CreatePurchaseReturnRequestValidator : AbstractValidator<CreatePurchaseReturnRequest>
{
    public CreatePurchaseReturnRequestValidator()
    {
        RuleFor(x => x.SupplierId).NotEmpty();
        RuleFor(x => x.BatchId).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.Reason)
            .NotEmpty()
            .Must(PurchaseReturnReasons.IsValid)
            .WithMessage("Choose a supported return reason.");
        RuleFor(x => x.Note).MaximumLength(500);
    }
}

public sealed class CreditPurchaseReturnRequestValidator : AbstractValidator<CreditPurchaseReturnRequest>
{
    public CreditPurchaseReturnRequestValidator()
    {
        RuleFor(x => x.CreditNote).NotEmpty().MaximumLength(80);
    }
}
