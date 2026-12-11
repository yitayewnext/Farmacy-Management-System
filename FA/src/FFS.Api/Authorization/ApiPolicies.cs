namespace FFS.Api.Authorization;

public static class ApiPolicies
{
    public const string SuperAdmin = "role:super-admin";
    public const string PermissionPrefix = "permission:";

    /// <summary>
    /// Stock-side reports (expiry, movement, recall): open to anyone who can see the reports section,
    /// not only holders of the financial-reports permission.
    /// </summary>
    public const string StockReports = "reports:stock";

    public static string For(string permissionCode) => PermissionPrefix + permissionCode;
}
