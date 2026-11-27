using FFS.Shared.Exceptions;

namespace FFS.Shared.Authentication;

public interface ICurrentUserService
{
    bool IsAuthenticated { get; }
    Guid? UserId { get; }
    string? Email { get; }
    string? Name { get; }
    string? Role { get; }
    Guid? BranchId { get; }
    IReadOnlyCollection<string> Permissions { get; }

    bool HasPermission(string permission);
    bool IsInRole(string role);
}

public static class CurrentUserExtensions
{
    public static Guid RequireUserId(this ICurrentUserService user) =>
        user.UserId ?? throw new UnauthorizedAppException("Authentication is required.");

    public static Guid RequireBranchId(this ICurrentUserService user) =>
        user.BranchId ?? throw new ForbiddenAppException(
            "Your account is not assigned to a branch. Ask an administrator to assign one.");
}
