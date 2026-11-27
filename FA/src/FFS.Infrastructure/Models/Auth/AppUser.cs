using FFS.Infrastructure.Models.Core;

namespace FFS.Infrastructure.Models.Auth;

public sealed class AppUser : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string RoleCode { get; set; } = string.Empty;
    public Guid? BranchId { get; set; }
    public Branch? Branch { get; set; }
    public string Status { get; set; } = "Active";
    public string LicenseNumber { get; set; } = string.Empty;
    public DateOnly? LicenseExpiresAt { get; set; }
    public DateTimeOffset? LicenseVerifiedAt { get; set; }
    public DateTimeOffset? PinSetAt { get; set; }
    public DateTimeOffset? LastActiveAt { get; set; }
    public DateOnly StartedAt { get; set; }
    public string Note { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public DateOnly? PasswordChangedAt { get; set; }
    public bool TwoFactorEnabled { get; set; }
    public string? TwoFactorSecret { get; set; }
    public int FailedLoginCount { get; set; }
    public DateTimeOffset? LockoutEnd { get; set; }
    public string SecurityStamp { get; set; } = Guid.NewGuid().ToString("N");
    public string? ActivationTokenHash { get; set; }
    public DateTimeOffset? ActivationTokenExpiresAt { get; set; }
    public bool IsArchived { get; set; }

    public ICollection<RefreshToken> RefreshTokens { get; set; } = [];
    public ICollection<TwoFactorRecoveryCode> RecoveryCodes { get; set; } = [];
    public ICollection<StaffShift> Shifts { get; set; } = [];
}
