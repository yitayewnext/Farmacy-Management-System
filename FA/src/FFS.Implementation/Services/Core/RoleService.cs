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
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Core;

public sealed class RoleService(
    IRolePermissionRepository overrides,
    ICurrentUserService currentUser,
    IAuditWriter audit,
    IClock clock,
    IUnitOfWork unitOfWork) : IRoleService
{
    public async Task<IReadOnlyList<RoleDto>> ListAsync(CancellationToken cancellationToken)
    {
        var all = await overrides.ListAsync(cancellationToken: cancellationToken);

        return SystemRoles.All
            .Select(role => new RoleDto
            {
                Code = role.Code,
                Name = role.Name,
                Rank = role.Rank,
                Scope = role.Scope,
                Description = role.Description,
                Editable = !string.Equals(role.Code, SystemRoles.SuperAdmin, StringComparison.Ordinal),
                Permissions = Effective(
                    role.Code,
                    all.Where(x => string.Equals(x.RoleCode, role.Code, StringComparison.OrdinalIgnoreCase)))
            })
            .ToList();
    }

    public IReadOnlyList<PermissionDto> Permissions() =>
        SystemPermissions.All
            .Select(permission => new PermissionDto
            {
                Code = permission.Code,
                Name = permission.Name,
                Group = permission.Group
            })
            .ToList();

    public async Task<RoleDto> SetPermissionsAsync(
        string roleCode,
        SetRolePermissionsRequest request,
        CancellationToken cancellationToken)
    {
        if (!SystemRoles.IsValid(roleCode))
        {
            throw new AppNotFoundException("The selected role was not found.");
        }

        var code = SystemRoles.Normalize(roleCode);
        if (string.Equals(code, SystemRoles.SuperAdmin, StringComparison.Ordinal))
        {
            throw new BusinessRuleAppException(
                "Super Admin always keeps every permission and cannot be edited.");
        }

        var invalid = request.Permissions
            .Where(permission => !SystemPermissions.IsValid(permission))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (invalid.Count > 0)
        {
            throw new ValidationAppException(
                [new ApiError("permissions", $"Unknown permission: {string.Join(", ", invalid)}.")],
                "One or more permissions are not recognised.");
        }

        var desired = new HashSet<string>(
            request.Permissions.Select(permission => SystemPermissions.Find(permission)!.Code),
            StringComparer.Ordinal);
        var defaults = new HashSet<string>(RolePermissionMatrix.For(code), StringComparer.Ordinal);

        var existing = await overrides.ListAsync([code], tracking: true, cancellationToken);
        overrides.RemoveRange(existing);

        foreach (var permission in desired.Except(defaults, StringComparer.Ordinal))
        {
            overrides.Add(new RolePermissionOverride
            {
                RoleCode = code,
                PermissionCode = permission,
                Granted = true,
                ChangedByUserId = currentUser.UserId,
                ChangedAt = clock.UtcNow
            });
        }

        foreach (var permission in defaults.Except(desired, StringComparer.Ordinal))
        {
            overrides.Add(new RolePermissionOverride
            {
                RoleCode = code,
                PermissionCode = permission,
                Granted = false,
                ChangedByUserId = currentUser.UserId,
                ChangedAt = clock.UtcNow
            });
        }

        audit.Write("Role permissions updated", "Role", code,
            $"{SystemRoles.Find(code)?.Name ?? code} now has {desired.Count} permission(s).",
            AuditCategories.Access, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var finalOverrides = await overrides.ListAsync([code], cancellationToken: cancellationToken);

        var descriptor = SystemRoles.Find(code)!;
        return new RoleDto
        {
            Code = descriptor.Code,
            Name = descriptor.Name,
            Rank = descriptor.Rank,
            Scope = descriptor.Scope,
            Description = descriptor.Description,
            Editable = true,
            Permissions = Effective(code, finalOverrides)
        };
    }

    private static IReadOnlyCollection<string> Effective(
        string roleCode,
        IEnumerable<RolePermissionOverride> overrides)
    {
        var granted = new HashSet<string>(
            RolePermissionMatrix.For(roleCode), StringComparer.Ordinal);
        foreach (var item in overrides)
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

        return granted.OrderBy(x => x, StringComparer.Ordinal).ToArray();
    }
}
