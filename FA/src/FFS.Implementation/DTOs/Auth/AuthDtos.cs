namespace FFS.Implementation.DTOs.Auth;

public sealed class LoginRequest
{
    public string Email { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string? Code { get; set; }
    public bool RememberMe { get; set; }
}

public sealed class TwoFactorLoginRequest
{
    public string ChallengeToken { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
}

public sealed class RefreshSessionRequest
{
    public string RefreshToken { get; set; } = string.Empty;
}

public sealed class LogoutRequest
{
    public string RefreshToken { get; set; } = string.Empty;
}

public sealed class LoginResponse
{
    public bool RequiresTwoFactor { get; init; }
    public string? ChallengeToken { get; init; }
    public AuthSessionDto? Session { get; init; }
}

public sealed class AuthSessionDto
{
    public string AccessToken { get; init; } = string.Empty;
    public string RefreshToken { get; init; } = string.Empty;
    public DateTimeOffset AccessTokenExpiresAt { get; init; }
    public UserProfileDto User { get; init; } = new();
}

public sealed class UserProfileDto
{
    public Guid Id { get; init; }
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Email { get; init; } = string.Empty;
    public string Phone { get; init; } = string.Empty;
    public string RoleCode { get; init; } = string.Empty;
    public string RoleName { get; init; } = string.Empty;
    public Guid? BranchId { get; init; }
    public string? BranchName { get; init; }
    public string Status { get; init; } = string.Empty;
    public string Initials { get; init; } = string.Empty;
    public bool TwoFactorEnabled { get; init; }
    public DateTimeOffset? LastActiveAt { get; init; }
    public DateOnly StartedAt { get; init; }
    public IReadOnlyCollection<string> Permissions { get; init; } = [];
}

public sealed class BootstrapRequest
{
    public string PharmacyLegalName { get; set; } = string.Empty;
    public string PharmacyTradingName { get; set; } = string.Empty;
    public string Tin { get; set; } = string.Empty;
    public string LicenseNumber { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string BranchName { get; set; } = string.Empty;
    public string BranchCode { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string AdminName { get; set; } = string.Empty;
    public string AdminEmail { get; set; } = string.Empty;
    public string AdminPassword { get; set; } = string.Empty;
}

public sealed class BootstrapStatusDto
{
    public bool IsInitialized { get; init; }
    public int UserCount { get; init; }
}

public sealed class ChangePasswordRequest
{
    public string CurrentPassword { get; set; } = string.Empty;
    public string NewPassword { get; set; } = string.Empty;
}

public sealed class TwoFactorSetupDto
{
    public string Secret { get; init; } = string.Empty;
    public string OtpAuthUri { get; init; } = string.Empty;
}

public sealed class EnableTwoFactorRequest
{
    public string Code { get; set; } = string.Empty;
}

public sealed class TwoFactorEnabledDto
{
    public IReadOnlyList<string> RecoveryCodes { get; init; } = [];
}

public sealed class DisableTwoFactorRequest
{
    public string Password { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
}

public sealed class PublicRegistrationRequest
{
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
}

public sealed class RegistrationSubmittedDto
{
    public Guid Id { get; init; }
    public string Status { get; init; } = string.Empty;
}

public sealed class LoginEventDto
{
    public Guid Id { get; init; }
    public DateTimeOffset OccurredAt { get; init; }
    public bool Succeeded { get; init; }
    public string FailureReason { get; init; } = string.Empty;
    public string? IpAddress { get; init; }
    public string? UserAgent { get; init; }
}

public sealed class RegistrationDecisionRequest
{
    public bool Approve { get; set; }
    public string? RoleCode { get; set; }
    public Guid? BranchId { get; set; }
    public string? Reason { get; set; }
}

public sealed class RegistrationRequestDto
{
    public Guid Id { get; init; }
    public string FullName { get; init; } = string.Empty;
    public string Email { get; init; } = string.Empty;
    public string Phone { get; init; } = string.Empty;
    public string Status { get; init; } = string.Empty;
    public DateTimeOffset? CreatedAt { get; init; }
    public DateTimeOffset? DecidedAt { get; init; }
    public string Reason { get; init; } = string.Empty;
    public Guid? CreatedUserId { get; init; }
}
