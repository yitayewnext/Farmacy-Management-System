using FFS.Implementation.DTOs.Auth;
using FFS.Shared.Security;
using FluentValidation;

namespace FFS.Implementation.Validators.Auth;

public sealed class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.Password).NotEmpty().MaximumLength(128);
    }
}

public sealed class TwoFactorLoginRequestValidator : AbstractValidator<TwoFactorLoginRequest>
{
    public TwoFactorLoginRequestValidator()
    {
        RuleFor(x => x.ChallengeToken).NotEmpty();
        RuleFor(x => x.Code).NotEmpty().MaximumLength(20);
    }
}

public sealed class BootstrapRequestValidator : AbstractValidator<BootstrapRequest>
{
    public BootstrapRequestValidator()
    {
        RuleFor(x => x.PharmacyLegalName).NotEmpty().MaximumLength(200);
        RuleFor(x => x.PharmacyTradingName).MaximumLength(200);
        RuleFor(x => x.Tin).MaximumLength(40);
        RuleFor(x => x.LicenseNumber).MaximumLength(80);
        RuleFor(x => x.Phone).MaximumLength(40);
        RuleFor(x => x.Email).EmailAddress().MaximumLength(256);
        RuleFor(x => x.Address).MaximumLength(400);
        RuleFor(x => x.BranchName).NotEmpty().MaximumLength(200);
        RuleFor(x => x.BranchCode).NotEmpty().MaximumLength(40);
        RuleFor(x => x.City).MaximumLength(120);
        RuleFor(x => x.AdminName).NotEmpty().MaximumLength(200);
        RuleFor(x => x.AdminEmail).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.AdminPassword)
            .NotEmpty()
            .MinimumLength(PasswordPolicy.MinimumLength)
            .WithMessage($"Use at least {PasswordPolicy.MinimumLength} characters.");
    }
}

public sealed class ChangePasswordRequestValidator : AbstractValidator<ChangePasswordRequest>
{
    public ChangePasswordRequestValidator()
    {
        RuleFor(x => x.CurrentPassword).NotEmpty().MaximumLength(128);
        RuleFor(x => x.NewPassword)
            .NotEmpty()
            .MinimumLength(PasswordPolicy.MinimumLength)
            .WithMessage($"Use at least {PasswordPolicy.MinimumLength} characters.")
            .NotEqual(x => x.CurrentPassword)
            .WithMessage("Choose a password different from the current one.");
    }
}

public sealed class EnableTwoFactorRequestValidator : AbstractValidator<EnableTwoFactorRequest>
{
    public EnableTwoFactorRequestValidator()
    {
        RuleFor(x => x.Code).NotEmpty().MaximumLength(20);
    }
}

public sealed class DisableTwoFactorRequestValidator : AbstractValidator<DisableTwoFactorRequest>
{
    public DisableTwoFactorRequestValidator()
    {
        RuleFor(x => x.Password).NotEmpty().MaximumLength(128);
        RuleFor(x => x.Code).NotEmpty().MaximumLength(20);
    }
}

public sealed class PublicRegistrationRequestValidator : AbstractValidator<PublicRegistrationRequest>
{
    public PublicRegistrationRequestValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.Phone).MaximumLength(40);
        RuleFor(x => x.Password)
            .NotEmpty()
            .MinimumLength(PasswordPolicy.MinimumLength)
            .WithMessage($"Use at least {PasswordPolicy.MinimumLength} characters.");
    }
}

public sealed class RegistrationDecisionRequestValidator : AbstractValidator<RegistrationDecisionRequest>
{
    public RegistrationDecisionRequestValidator()
    {
        RuleFor(x => x.Reason).MaximumLength(1000);
        When(x => x.Approve, () =>
        {
            RuleFor(x => x.RoleCode).NotEmpty();
            RuleFor(x => x.TemporaryPassword)
                .NotEmpty()
                .MinimumLength(PasswordPolicy.MinimumLength)
                .WithMessage($"Use at least {PasswordPolicy.MinimumLength} characters.");
        });
    }
}
