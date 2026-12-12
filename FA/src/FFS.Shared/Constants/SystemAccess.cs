namespace FFS.Shared.Constants;

public sealed record RoleDescriptor(
    string Code,
    string Name,
    int Rank,
    string Scope,
    string Description);

public sealed record PermissionDescriptor(string Code, string Name, string Group);

public static class SystemRoles
{
    public const string SuperAdmin = "SuperAdmin";
    public const string ChiefPharmacist = "ChiefPharmacist";
    public const string DispensingPharmacist = "DispensingPharmacist";
    public const string StoreManager = "StoreManager";

    public static IReadOnlyList<RoleDescriptor> All { get; } =
    [
        new(SuperAdmin, "Super Admin", 1, "All branches · full control",
            "Owns system configuration, staff access and financial reporting."),
        new(ChiefPharmacist, "Chief Pharmacist", 2, "Assigned branch · clinical authority",
            "Approves stock adjustments, oversees controlled drugs and adds new drug items."),
        new(DispensingPharmacist, "Dispensing Pharmacist / Cashier", 3, "Assigned branch · counter desk",
            "Dispenses prescriptions at the counter, runs POS sales and balances the cash drawer."),
        new(StoreManager, "Store Manager", 4, "Assigned branch · store room",
            "Receives GRN deliveries, raises supplier orders and runs stock audits.")
    ];

    public static bool IsValid(string? code) =>
        !string.IsNullOrWhiteSpace(code) &&
        All.Any(role => string.Equals(role.Code, code, StringComparison.OrdinalIgnoreCase));

    public static RoleDescriptor? Find(string? code) =>
        All.FirstOrDefault(role => string.Equals(role.Code, code, StringComparison.OrdinalIgnoreCase));

    public static string Normalize(string code) => Find(code)?.Code ?? code;
}

public static class SystemPermissions
{
    public const string ManageSettings = "settings.manage";
    public const string ManageStaff = "staff.manage";
    public const string ManageBranches = "branches.manage";
    public const string ViewFinancialReports = "reports.financial";
    public const string ExportAuditLogs = "audit.export";
    public const string VerifyPrescriptions = "prescriptions.verify";
    public const string OverseeControlledDrugs = "controlled.oversee";
    public const string AddDrugItems = "drugs.add";
    public const string ApproveStockAdjustments = "adjustments.approve";
    public const string ReceiveGrn = "grn.receive";
    public const string RaiseSupplierOrders = "orders.raise";
    public const string AuditStockCounts = "stock.audit";
    public const string ProcessPosSales = "pos.sales";
    public const string ApplyBillingDiscount = "billing.discount";
    public const string ManageDrawer = "drawer.manage";
    public const string RecordRefunds = "refunds.record";

    public const string GroupOversight = "System & oversight";
    public const string GroupClinical = "Clinical";
    public const string GroupSupply = "Stock & supply";
    public const string GroupCounter = "Counter & cash";

    public static IReadOnlyList<PermissionDescriptor> All { get; } =
    [
        new(ManageSettings, "Manage system settings", GroupOversight),
        new(ManageStaff, "Manage staff & roles", GroupOversight),
        new(ManageBranches, "Manage branches", GroupOversight),
        new(ViewFinancialReports, "View financial reports", GroupOversight),
        new(ExportAuditLogs, "Export audit logs", GroupOversight),
        new(VerifyPrescriptions, "Verify prescriptions", GroupClinical),
        new(OverseeControlledDrugs, "Oversee controlled drugs", GroupClinical),
        new(AddDrugItems, "Add new drug items", GroupClinical),
        new(ApproveStockAdjustments, "Approve stock adjustments", GroupClinical),
        new(ReceiveGrn, "Receive GRN", GroupSupply),
        new(RaiseSupplierOrders, "Raise supplier orders", GroupSupply),
        new(AuditStockCounts, "Audit stock counts", GroupSupply),
        new(ProcessPosSales, "Process POS sales", GroupCounter),
        new(ApplyBillingDiscount, "Apply invoice discounts", GroupCounter),
        new(ManageDrawer, "Open / close drawer", GroupCounter),
        new(RecordRefunds, "Record refunds", GroupCounter)
    ];

    public static bool IsValid(string? code) =>
        !string.IsNullOrWhiteSpace(code) &&
        All.Any(permission => string.Equals(permission.Code, code, StringComparison.OrdinalIgnoreCase));

    public static PermissionDescriptor? Find(string? code) =>
        All.FirstOrDefault(permission =>
            string.Equals(permission.Code, code, StringComparison.OrdinalIgnoreCase));

    public static IReadOnlyCollection<string> AllCodes { get; } =
        All.Select(permission => permission.Code).ToArray();
}

public static class RolePermissionMatrix
{
    private static readonly IReadOnlyDictionary<string, IReadOnlyCollection<string>> Defaults =
        new Dictionary<string, IReadOnlyCollection<string>>(StringComparer.OrdinalIgnoreCase)
        {
            [SystemRoles.SuperAdmin] = SystemPermissions.AllCodes,
            [SystemRoles.ChiefPharmacist] =
            [
                SystemPermissions.ViewFinancialReports,
                SystemPermissions.ExportAuditLogs,
                SystemPermissions.VerifyPrescriptions,
                SystemPermissions.OverseeControlledDrugs,
                SystemPermissions.AddDrugItems,
                SystemPermissions.ApproveStockAdjustments,
                SystemPermissions.ReceiveGrn,
                SystemPermissions.RaiseSupplierOrders,
                SystemPermissions.AuditStockCounts,
                SystemPermissions.RecordRefunds
            ],
            [SystemRoles.DispensingPharmacist] =
            [
                SystemPermissions.VerifyPrescriptions,
                SystemPermissions.ProcessPosSales,
                SystemPermissions.ManageDrawer,
                SystemPermissions.RecordRefunds
            ],
            [SystemRoles.StoreManager] =
            [
                SystemPermissions.ReceiveGrn,
                SystemPermissions.RaiseSupplierOrders,
                SystemPermissions.AuditStockCounts
            ]
        };

    public static IReadOnlyCollection<string> For(string roleCode)
    {
        var code = SystemRoles.Normalize(roleCode);
        return Defaults.TryGetValue(code, out var permissions)
            ? permissions
            : [];
    }

    public static bool IsGrantedByDefault(string roleCode, string permissionCode) =>
        For(roleCode).Contains(permissionCode, StringComparer.OrdinalIgnoreCase);
}
