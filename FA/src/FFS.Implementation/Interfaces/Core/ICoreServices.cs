using FFS.Implementation.DTOs.Auth;
using FFS.Implementation.DTOs.Core;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Core;

public interface IStaffService
{
    Task<PagedResult<StaffDto>> ListAsync(
        PageRequest page,
        string? search,
        string? status,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<StaffDto> GetAsync(Guid id, CancellationToken cancellationToken);

    Task<StaffCreatedDto> CreateAsync(CreateStaffRequest request, CancellationToken cancellationToken);

    Task<StaffDto> UpdateAsync(Guid id, UpdateStaffRequest request, CancellationToken cancellationToken);

    Task<StaffDto> SetStatusAsync(Guid id, SetStaffStatusRequest request, CancellationToken cancellationToken);

    Task<StaffDto> RenewLicenseAsync(Guid id, CancellationToken cancellationToken);

    /// <summary>Gives an account that has no password yet a new way in. Earlier links stop working.</summary>
    Task<StaffCreatedDto> InviteAsync(Guid id, CancellationToken cancellationToken);

    /// <summary>Accepts an activation link: sets the first password and opens the account.</summary>
    Task ActivateAsync(string token, string password, CancellationToken cancellationToken);
}

public interface IRoleService
{
    Task<IReadOnlyList<RoleDto>> ListAsync(CancellationToken cancellationToken);

    IReadOnlyList<PermissionDto> Permissions();

    Task<RoleDto> SetPermissionsAsync(
        string roleCode,
        SetRolePermissionsRequest request,
        CancellationToken cancellationToken);
}

public interface IShiftService
{
    Task<PagedResult<ShiftDto>> ListAsync(
        PageRequest page,
        Guid? branchId,
        bool openOnly,
        CancellationToken cancellationToken);

    Task<ShiftDto> OpenAsync(OpenShiftRequest request, CancellationToken cancellationToken);

    Task<ShiftDto> CloseAsync(Guid shiftId, CloseShiftRequest request, CancellationToken cancellationToken);
}

public interface IBranchService
{
    Task<IReadOnlyList<BranchDto>> ListAsync(bool includeArchived, CancellationToken cancellationToken);

    Task<BranchDto> GetAsync(Guid id, CancellationToken cancellationToken);

    Task<BranchDto> CreateAsync(BranchRequest request, CancellationToken cancellationToken);

    Task<BranchDto> UpdateAsync(Guid id, BranchRequest request, CancellationToken cancellationToken);

    Task<BranchDto> SetStateAsync(Guid id, SetBranchStateRequest request, CancellationToken cancellationToken);

    Task<BranchDto> ArchiveAsync(Guid id, CancellationToken cancellationToken);
}

public interface ISettingsService
{
    Task<OrganizationSettingsDto> GetAsync(CancellationToken cancellationToken);

    Task<OrganizationSettingsDto> UpdatePharmacyAsync(
        UpdatePharmacyRequest request,
        CancellationToken cancellationToken);

    Task<OrganizationSettingsDto> UpdateFinanceAsync(
        UpdateFinanceRequest request,
        CancellationToken cancellationToken);

    Task<NotificationPreferencesDto> GetPreferencesAsync(Guid userId, CancellationToken cancellationToken);

    Task<NotificationPreferencesDto> UpdatePreferencesAsync(
        Guid userId,
        UpdatePreferencesRequest request,
        CancellationToken cancellationToken);

    Task<UserProfileDto> UpdateProfileAsync(
        Guid userId,
        UpdateMyProfileRequest request,
        CancellationToken cancellationToken);
}
