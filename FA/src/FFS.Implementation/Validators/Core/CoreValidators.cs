using FFS.Implementation.DTOs.Core;
using FFS.Shared.Constants;
using FFS.Shared.Security;
using FluentValidation;

namespace FFS.Implementation.Validators.Core;

public sealed class CreateStaffRequestValidator : AbstractValidator<CreateStaffRequest>
{
    public CreateStaffRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.Phone).MaximumLength(40);
        RuleFor(x => x.RoleCode)
            .NotEmpty()
            .Must(SystemRoles.IsValid)
            .WithMessage("Choose a valid staff role.");
        RuleFor(x => x.LicenseNumber).MaximumLength(80);
        RuleFor(x => x.Note).MaximumLength(500);
        RuleFor(x => x.TemporaryPassword)
            .MinimumLength(PasswordPolicy.MinimumLength)
            .When(x => !string.IsNullOrEmpty(x.TemporaryPassword))
            .WithMessage($"Use at least {PasswordPolicy.MinimumLength} characters.");
    }
}

public sealed class UpdateStaffRequestValidator : AbstractValidator<UpdateStaffRequest>
{
    public UpdateStaffRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.Phone).MaximumLength(40);
        RuleFor(x => x.RoleCode)
            .NotEmpty()
            .Must(SystemRoles.IsValid)
            .WithMessage("Choose a valid staff role.");
        RuleFor(x => x.LicenseNumber).MaximumLength(80);
        RuleFor(x => x.Note).MaximumLength(500);
    }
}

public sealed class SetStaffStatusRequestValidator : AbstractValidator<SetStaffStatusRequest>
{
    public SetStaffStatusRequestValidator()
    {
        RuleFor(x => x.Status)
            .NotEmpty()
            .Must(StaffStatuses.IsValid)
            .WithMessage("Choose Active, Suspended or Invited.");
    }
}

public sealed class SetRolePermissionsRequestValidator : AbstractValidator<SetRolePermissionsRequest>
{
    public SetRolePermissionsRequestValidator()
    {
        RuleFor(x => x.Permissions).NotNull();
        RuleForEach(x => x.Permissions)
            .Must(SystemPermissions.IsValid)
            .WithMessage("Unknown permission code.");
    }
}

public sealed class OpenShiftRequestValidator : AbstractValidator<OpenShiftRequest>
{
    public OpenShiftRequestValidator()
    {
        RuleFor(x => x.OpeningFloat).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.Note).MaximumLength(500);
    }
}

public sealed class CloseShiftRequestValidator : AbstractValidator<CloseShiftRequest>
{
    public CloseShiftRequestValidator()
    {
        RuleFor(x => x.CountedCash).GreaterThanOrEqualTo(0m);
        RuleFor(x => x.Note).MaximumLength(500);
    }
}

public sealed class BranchRequestValidator : AbstractValidator<BranchRequest>
{
    public BranchRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Code).NotEmpty().MaximumLength(40);
        RuleFor(x => x.Kind)
            .NotEmpty()
            .Must(BranchKinds.IsValid)
            .WithMessage("Choose warehouse or branch.");
        RuleFor(x => x.State)
            .NotEmpty()
            .Must(BranchStates.IsValid)
            .WithMessage("Choose an active, opening-soon or paused state.");
        RuleFor(x => x.City).MaximumLength(120);
        RuleFor(x => x.ManagerName).MaximumLength(200);
        RuleFor(x => x.Phone).MaximumLength(40);
        RuleFor(x => x.Address).MaximumLength(400);
        RuleFor(x => x.Hours).MaximumLength(120);
        RuleFor(x => x.LicenceNo).MaximumLength(80);
    }
}

public sealed class SetBranchStateRequestValidator : AbstractValidator<SetBranchStateRequest>
{
    public SetBranchStateRequestValidator()
    {
        RuleFor(x => x.State)
            .NotEmpty()
            .Must(BranchStates.IsValid)
            .WithMessage("Choose an active, opening-soon or paused state.");
    }
}

public sealed class UpdatePharmacyRequestValidator : AbstractValidator<UpdatePharmacyRequest>
{
    public UpdatePharmacyRequestValidator()
    {
        RuleFor(x => x.LegalName).NotEmpty().MaximumLength(200);
        RuleFor(x => x.TradingName).MaximumLength(200);
        RuleFor(x => x.Tin).MaximumLength(40);
        RuleFor(x => x.LicenseNumber).MaximumLength(80);
        RuleFor(x => x.Phone).MaximumLength(40);
        RuleFor(x => x.Email).EmailAddress().MaximumLength(256).When(x => !string.IsNullOrEmpty(x.Email));
        RuleFor(x => x.Address).MaximumLength(400);
    }
}

public sealed class UpdateFinanceRequestValidator : AbstractValidator<UpdateFinanceRequest>
{
    public UpdateFinanceRequestValidator()
    {
        RuleFor(x => x.VatRate).InclusiveBetween(0m, 100m);
        RuleFor(x => x.Currency).MaximumLength(10);
        RuleFor(x => x.Rounding)
            .NotEmpty()
            .Must(RoundingModes.IsValid)
            .WithMessage("Choose a supported rounding mode.");
        RuleFor(x => x.InvoicePrefix).NotEmpty().MaximumLength(20);
        RuleFor(x => x.InvoiceNext).InclusiveBetween(1, int.MaxValue - 1);
        RuleFor(x => x.ReceiptPrefix).NotEmpty().MaximumLength(20);
        RuleFor(x => x.ReceiptNext).InclusiveBetween(1, int.MaxValue - 1);
        RuleFor(x => x.ReceiptFooter).MaximumLength(500);
    }
}

public sealed class UpdatePreferencesRequestValidator : AbstractValidator<UpdatePreferencesRequest>
{
    public UpdatePreferencesRequestValidator()
    {
        RuleFor(x => x.SessionTimeoutMinutes).InclusiveBetween(5, 480);
    }
}

public sealed class UpdateMyProfileRequestValidator : AbstractValidator<UpdateMyProfileRequest>
{
    public UpdateMyProfileRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.Phone).MaximumLength(40);
    }
}
