using FFS.Implementation.DTOs.Platform;
using FluentValidation;

namespace FFS.Implementation.Validators.Platform;

public sealed class MarkNotificationsReadRequestValidator : AbstractValidator<MarkNotificationsReadRequest>
{
    public MarkNotificationsReadRequestValidator()
    {
        RuleFor(x => x.Ids)
            .NotEmpty()
            .WithMessage("Select at least one notification.");
        RuleFor(x => x.Ids.Count).LessThanOrEqualTo(500);
        RuleForEach(x => x.Ids)
            .NotEmpty()
            .MaximumLength(200);
    }
}
