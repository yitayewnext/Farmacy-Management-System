namespace FFS.Implementation.DTOs.Core;

public sealed class StaffDto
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
    public string LicenseNumber { get; init; } = string.Empty;
    public DateOnly? LicenseExpiresAt { get; init; }
    public DateTimeOffset? LicenseVerifiedAt { get; init; }
    public DateTimeOffset? PinSetAt { get; init; }
    public DateTimeOffset? LastActiveAt { get; init; }
    public DateOnly StartedAt { get; init; }
    public string Note { get; init; } = string.Empty;
    public bool TwoFactorEnabled { get; init; }
    public IReadOnlyCollection<string> Permissions { get; init; } = [];
}

public sealed class CreateStaffRequest
{
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string RoleCode { get; set; } = string.Empty;
    public Guid? BranchId { get; set; }
    public string? LicenseNumber { get; set; }
    public DateOnly? LicenseExpiresAt { get; set; }
    public string? Note { get; set; }
    public string? TemporaryPassword { get; set; }
}

public sealed class StaffCreatedDto
{
    public StaffDto Staff { get; init; } = new();
    /// <summary>Set only when the server generated a password, which happens when email is not configured.</summary>
    public string? TemporaryPassword { get; init; }
    /// <summary>True when the activation email left the server, false when sending failed, null when none was due.</summary>
    public bool? InvitationSent { get; init; }
}

public sealed class UpdateStaffRequest
{
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string RoleCode { get; set; } = string.Empty;
    public Guid? BranchId { get; set; }
    public string? LicenseNumber { get; set; }
    public DateOnly? LicenseExpiresAt { get; set; }
    public string? Note { get; set; }
}

public sealed class SetStaffStatusRequest
{
    public string Status { get; set; } = string.Empty;
}

public sealed class RoleDto
{
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public int Rank { get; init; }
    public string Scope { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public bool Editable { get; init; }
    public IReadOnlyCollection<string> Permissions { get; init; } = [];
}

public sealed class PermissionDto
{
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Group { get; init; } = string.Empty;
}

public sealed class SetRolePermissionsRequest
{
    public IReadOnlyCollection<string> Permissions { get; set; } = [];
}

public sealed class ShiftDto
{
    public Guid Id { get; init; }
    public string Number { get; init; } = string.Empty;
    public Guid StaffId { get; init; }
    public string StaffName { get; init; } = string.Empty;
    public Guid BranchId { get; init; }
    public string BranchName { get; init; } = string.Empty;
    public DateTimeOffset OpenedAt { get; init; }
    public DateTimeOffset? ClosedAt { get; init; }
    public decimal OpeningFloat { get; init; }
    public decimal CashSales { get; init; }
    public decimal CardSales { get; init; }
    public decimal MobileSales { get; init; }
    public decimal Payouts { get; init; }
    public decimal? CountedCash { get; init; }
    public decimal Expected { get; init; }
    public decimal? Variance { get; init; }
    public string Status { get; init; } = "Open";
    public string Note { get; init; } = string.Empty;
}

public sealed class OpenShiftRequest
{
    public Guid? BranchId { get; set; }
    public decimal OpeningFloat { get; set; }
    public string? Note { get; set; }
}

public sealed class CloseShiftRequest
{
    public decimal CountedCash { get; set; }
    public string? Note { get; set; }
}

public sealed class BranchDto
{
    public Guid Id { get; init; }
    public string Code { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Kind { get; init; } = string.Empty;
    public string State { get; init; } = string.Empty;
    public string City { get; init; } = string.Empty;
    public string ManagerName { get; init; } = string.Empty;
    public string Phone { get; init; } = string.Empty;
    public string Address { get; init; } = string.Empty;
    public string Hours { get; init; } = string.Empty;
    public string LicenceNo { get; init; } = string.Empty;
    public DateOnly? LicenceExpiry { get; init; }
    public DateOnly? OpenedOn { get; init; }
    public int StaffCount { get; init; }
    public int StockUnits { get; init; }
    public decimal StockValue { get; init; }
}

public sealed class BranchRequest
{
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Kind { get; set; } = "branch";
    public string State { get; set; } = "active";
    public string City { get; set; } = string.Empty;
    public string ManagerName { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string Hours { get; set; } = string.Empty;
    public string LicenceNo { get; set; } = string.Empty;
    public DateOnly? LicenceExpiry { get; set; }
}

public sealed class SetBranchStateRequest
{
    public string State { get; set; } = string.Empty;
}

public sealed class PharmacyProfileDto
{
    public string LegalName { get; init; } = string.Empty;
    public string TradingName { get; init; } = string.Empty;
    public string Tin { get; init; } = string.Empty;
    public string LicenseNumber { get; init; } = string.Empty;
    public string Phone { get; init; } = string.Empty;
    public string Email { get; init; } = string.Empty;
    public string Address { get; init; } = string.Empty;
    public DateOnly? LicenseExpiresAt { get; init; }
}

public sealed class UpdatePharmacyRequest
{
    public string LegalName { get; set; } = string.Empty;
    public string TradingName { get; set; } = string.Empty;
    public string Tin { get; set; } = string.Empty;
    public string LicenseNumber { get; set; } = string.Empty;
    public DateOnly? LicenseExpiresAt { get; set; }
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
}

public sealed class FinanceSettingsDto
{
    public decimal VatRate { get; init; }
    public string Currency { get; init; } = string.Empty;
    public string Rounding { get; init; } = string.Empty;
    public string InvoicePrefix { get; init; } = string.Empty;
    public int InvoiceNext { get; init; }
    public string ReceiptPrefix { get; init; } = string.Empty;
    public int ReceiptNext { get; init; }
    public string ReceiptFooter { get; init; } = string.Empty;
}

public sealed class UpdateFinanceRequest
{
    public decimal VatRate { get; set; }
    public string Currency { get; set; } = string.Empty;
    public string Rounding { get; set; } = string.Empty;
    public string InvoicePrefix { get; set; } = string.Empty;
    public int InvoiceNext { get; set; }
    public string ReceiptPrefix { get; set; } = string.Empty;
    public int ReceiptNext { get; set; }
    public string ReceiptFooter { get; set; } = string.Empty;
}

public sealed class OrganizationSettingsDto
{
    public PharmacyProfileDto Pharmacy { get; init; } = new();
    public FinanceSettingsDto Finance { get; init; } = new();
    public DateTimeOffset? LastBackupAt { get; init; }
}

public sealed class SupportContactDto
{
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Hours { get; set; } = string.Empty;
}

public sealed class NotificationPreferencesDto
{
    public bool LowStock { get; init; }
    public bool Expiry { get; init; }
    public bool Transfers { get; init; }
    public bool Claims { get; init; }
    public bool Requisitions { get; init; }
    public bool DailySummary { get; init; }
    public bool WeeklyReport { get; init; }
    public int SessionTimeoutMinutes { get; init; }
    public DateOnly? LastPasswordChangeAt { get; init; }
}

public sealed class UpdatePreferencesRequest
{
    public bool LowStock { get; set; }
    public bool Expiry { get; set; }
    public bool Transfers { get; set; }
    public bool Claims { get; set; }
    public bool Requisitions { get; set; }
    public bool DailySummary { get; set; }
    public bool WeeklyReport { get; set; }
    public int SessionTimeoutMinutes { get; set; } = 30;
}

public sealed class UpdateMyProfileRequest
{
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
}
