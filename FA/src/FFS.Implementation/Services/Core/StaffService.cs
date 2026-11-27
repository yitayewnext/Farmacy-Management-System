using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Auth;
using FFS.Implementation.Interfaces.Core;
using FFS.Infrastructure.Models.Auth;
using FFS.Infrastructure.Models.Core;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Core;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Exceptions;
using FFS.Shared.Security;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Core;

public sealed class StaffService(
    IUserAccountRepository users,
    IBranchRepository branches,
    IRolePermissionRepository roleOverrides,
    ICurrentUserService currentUser,
    IPasswordHasher passwordHasher,
    IDocumentNumberGenerator numbers,
    IAuditWriter audit,
    IClock clock,
    IUnitOfWork unitOfWork) : IStaffService
{
    public async Task<PagedResult<StaffDto>> ListAsync(
        PageRequest page,
        string? search,
        string? status,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var (items, total) = await users.SearchAsync(
            search,
            status,
            branchId,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var permissions = await PermissionsByRoleAsync(items.Select(x => x.RoleCode), cancellationToken);
        return PagedResult<StaffDto>.From(
            items.Select(x => Map(x, permissions.GetValueOrDefault(x.RoleCode) ?? [])).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<StaffDto> GetAsync(Guid id, CancellationToken cancellationToken)
    {
        var user = await users.FindByIdAsync(id, withBranch: true, cancellationToken: cancellationToken);
        if (user is null || user.IsArchived)
        {
            throw new AppNotFoundException("The staff account was not found.");
        }

        var permissions = await PermissionsByRoleAsync([user.RoleCode], cancellationToken);
        return Map(user, permissions.GetValueOrDefault(user.RoleCode) ?? []);
    }

    public async Task<StaffCreatedDto> CreateAsync(
        CreateStaffRequest request,
        CancellationToken cancellationToken)
    {
        if (!SystemRoles.IsValid(request.RoleCode))
        {
            throw new ValidationAppException("roleCode", "Choose a valid staff role.");
        }

        var roleCode = SystemRoles.Normalize(request.RoleCode);
        await ValidateBranchAsync(roleCode, request.BranchId, cancellationToken);

        var email = request.Email.Trim().ToLowerInvariant();
        if (await users.EmailExistsAsync(email, cancellationToken: cancellationToken))
        {
            throw new ConflictAppException("Another staff account already uses this email.");
        }

        var generatedPassword = string.IsNullOrWhiteSpace(request.TemporaryPassword);
        var temporaryPassword = generatedPassword
            ? ServiceHelpers.GenerateTemporaryPassword()
            : request.TemporaryPassword!;

        if (!PasswordPolicy.IsAcceptable(temporaryPassword))
        {
            throw new ValidationAppException(
                "temporaryPassword",
                $"Use at least {PasswordPolicy.MinimumLength} characters.");
        }

        var user = new AppUser
        {
            Code = await numbers.NextAsync(DocumentDefaults.Staff, cancellationToken),
            Name = request.Name.Trim(),
            Email = email,
            Phone = request.Phone.Trim(),
            RoleCode = roleCode,
            BranchId = request.BranchId,
            Status = StaffStatuses.Active,
            LicenseNumber = request.LicenseNumber?.Trim() ?? string.Empty,
            LicenseExpiresAt = request.LicenseExpiresAt,
            LicenseVerifiedAt = request.LicenseExpiresAt is null ? null : clock.UtcNow,
            StartedAt = clock.Today,
            Note = request.Note?.Trim() ?? string.Empty,
            PasswordHash = passwordHasher.Hash(temporaryPassword),
            PasswordChangedAt = clock.Today
        };

        users.Add(user);
        audit.Write("Staff added", "User", user.Id.ToString(),
            $"{user.Name} was added as {SystemRoles.Find(roleCode)?.Name ?? roleCode}.",
            AuditCategories.Staff, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var permissions = await PermissionsByRoleAsync([roleCode], cancellationToken);
        return new StaffCreatedDto
        {
            Staff = Map(user, permissions.GetValueOrDefault(roleCode) ?? []),
            TemporaryPassword = generatedPassword ? temporaryPassword : null
        };
    }

    public async Task<StaffDto> UpdateAsync(
        Guid id,
        UpdateStaffRequest request,
        CancellationToken cancellationToken)
    {
        var user = await users.FindByIdAsync(id, withBranch: true, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The staff account was not found.");
        if (user.IsArchived)
        {
            throw new AppNotFoundException("The staff account was not found.");
        }

        if (!SystemRoles.IsValid(request.RoleCode))
        {
            throw new ValidationAppException("roleCode", "Choose a valid staff role.");
        }

        var roleCode = SystemRoles.Normalize(request.RoleCode);
        await ValidateBranchAsync(roleCode, request.BranchId, cancellationToken);

        if (user.RoleCode == SystemRoles.SuperAdmin && roleCode != SystemRoles.SuperAdmin)
        {
            await EnsureAnotherSuperAdminAsync(user.Id, cancellationToken);
        }

        var email = request.Email.Trim().ToLowerInvariant();
        if (await users.EmailExistsAsync(email, id, cancellationToken))
        {
            throw new ConflictAppException("Another staff account already uses this email.");
        }

        var previousRole = user.RoleCode;
        user.Name = request.Name.Trim();
        user.Email = email;
        user.Phone = request.Phone.Trim();
        user.RoleCode = roleCode;
        user.BranchId = request.BranchId;
        user.LicenseNumber = request.LicenseNumber?.Trim() ?? string.Empty;
        user.LicenseExpiresAt = request.LicenseExpiresAt;
        user.Note = request.Note?.Trim() ?? string.Empty;

        audit.Write("Staff updated", "User", user.Id.ToString(),
            previousRole == roleCode
                ? "Staff profile details were updated."
                : $"Role changed from {previousRole} to {roleCode}.",
            AuditCategories.Staff,
            previousRole == roleCode ? AuditSeverities.Info : AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var permissions = await PermissionsByRoleAsync([roleCode], cancellationToken);
        return Map(user, permissions.GetValueOrDefault(roleCode) ?? []);
    }

    public async Task<StaffDto> SetStatusAsync(
        Guid id,
        SetStaffStatusRequest request,
        CancellationToken cancellationToken)
    {
        if (!StaffStatuses.IsValid(request.Status))
        {
            throw new ValidationAppException("status", "Choose Active, Suspended or Invited.");
        }

        var user = await users.FindByIdAsync(id, withBranch: true, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The staff account was not found.");
        if (user.IsArchived)
        {
            throw new AppNotFoundException("The staff account was not found.");
        }

        if (user.Id == currentUser.UserId &&
            !string.Equals(request.Status, StaffStatuses.Active, StringComparison.OrdinalIgnoreCase))
        {
            throw new BusinessRuleAppException("You cannot suspend your own account.");
        }

        if (user.RoleCode == SystemRoles.SuperAdmin &&
            !string.Equals(request.Status, StaffStatuses.Active, StringComparison.OrdinalIgnoreCase))
        {
            await EnsureAnotherSuperAdminAsync(user.Id, cancellationToken);
        }

        user.Status = StaffStatuses.IsValid(request.Status)
            ? request.Status
            : user.Status;

        if (!string.Equals(user.Status, StaffStatuses.Active, StringComparison.OrdinalIgnoreCase))
        {
            var tokens = await users.ListActiveRefreshTokensAsync(user.Id, cancellationToken);
            foreach (var token in tokens)
            {
                token.RevokedAt = clock.UtcNow;
            }
        }
        else
        {
            user.FailedLoginCount = 0;
            user.LockoutEnd = null;
        }

        audit.Write("Staff status changed", "User", user.Id.ToString(),
            $"{user.Name} is now {user.Status}.", AuditCategories.Staff, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var permissions = await PermissionsByRoleAsync([user.RoleCode], cancellationToken);
        return Map(user, permissions.GetValueOrDefault(user.RoleCode) ?? []);
    }

    public async Task<StaffDto> RenewLicenseAsync(Guid id, CancellationToken cancellationToken)
    {
        var user = await users.FindByIdAsync(id, withBranch: true, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The staff account was not found.");
        if (user.IsArchived)
        {
            throw new AppNotFoundException("The staff account was not found.");
        }

        if (string.IsNullOrWhiteSpace(user.LicenseNumber))
        {
            throw new BusinessRuleAppException(
                "Add a professional licence number before renewing.");
        }

        var baseDate = user.LicenseExpiresAt is { } expiry && expiry > clock.Today
            ? expiry
            : clock.Today;

        user.LicenseExpiresAt = baseDate.AddYears(1);
        user.LicenseVerifiedAt = clock.UtcNow;

        audit.Write("Licence renewed", "User", user.Id.ToString(),
            $"{user.Name}'s professional licence was renewed to {user.LicenseExpiresAt:yyyy-MM-dd}.",
            AuditCategories.Staff, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var permissions = await PermissionsByRoleAsync([user.RoleCode], cancellationToken);
        return Map(user, permissions.GetValueOrDefault(user.RoleCode) ?? []);
    }

    private async Task ValidateBranchAsync(
        string roleCode,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        if (branchId is null)
        {
            if (roleCode != SystemRoles.SuperAdmin)
            {
                throw new ValidationAppException("branchId", "A branch is required for this role.");
            }

            return;
        }

        var exists = await branches.ExistsAsync(branchId.Value, cancellationToken);
        if (!exists)
        {
            throw new ValidationAppException("branchId", "Choose an existing branch.");
        }
    }

    private async Task EnsureAnotherSuperAdminAsync(Guid userId, CancellationToken cancellationToken)
    {
        var others = await users.CountActiveSuperAdminsExceptAsync(userId, cancellationToken);

        if (others == 0)
        {
            throw new BusinessRuleAppException(
                "Keep at least one active Super Admin before changing this account.");
        }
    }

    private async Task<Dictionary<string, IReadOnlyCollection<string>>> PermissionsByRoleAsync(
        IEnumerable<string> roles,
        CancellationToken cancellationToken)
    {
        var roleCodes = roles.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var overrides = await roleOverrides.ListAsync(roleCodes, cancellationToken: cancellationToken);

        return roleCodes.ToDictionary(
            role => role,
            role =>
            {
                var granted = new HashSet<string>(
                    RolePermissionMatrix.For(role), StringComparer.OrdinalIgnoreCase);
                foreach (var item in overrides.Where(x => x.RoleCode == role))
                {
                    if (item.Granted)
                    {
                        granted.Add(item.PermissionCode);
                    }
                    else
                    {
                        granted.Remove(item.PermissionCode);
                    }
                }

                return (IReadOnlyCollection<string>)granted.OrderBy(x => x, StringComparer.Ordinal).ToArray();
            },
            StringComparer.OrdinalIgnoreCase);
    }

    private static StaffDto Map(AppUser user, IReadOnlyCollection<string> permissions) => new()
    {
        Id = user.Id,
        Code = user.Code,
        Name = user.Name,
        Email = user.Email,
        Phone = user.Phone,
        RoleCode = user.RoleCode,
        RoleName = SystemRoles.Find(user.RoleCode)?.Name ?? user.RoleCode,
        BranchId = user.BranchId,
        BranchName = user.Branch?.Name,
        Status = user.Status,
        LicenseNumber = user.LicenseNumber,
        LicenseExpiresAt = user.LicenseExpiresAt,
        LicenseVerifiedAt = user.LicenseVerifiedAt,
        PinSetAt = user.PinSetAt,
        LastActiveAt = user.LastActiveAt,
        StartedAt = user.StartedAt,
        Note = user.Note,
        TwoFactorEnabled = user.TwoFactorEnabled,
        Permissions = permissions
    };
}
