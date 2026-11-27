namespace FFS.Api.Authorization;

public static class ApiPolicies
{
    public const string SuperAdmin = "role:super-admin";
    public const string PermissionPrefix = "permission:";

    public static string For(string permissionCode) => PermissionPrefix + permissionCode;
}
