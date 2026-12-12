namespace FFS.Shared.Constants;

public static class StaffStatuses
{
    public const string Active = "Active";
    public const string Suspended = "Suspended";
    public const string Invited = "Invited";
    public static readonly IReadOnlyList<string> All = [Active, Suspended, Invited];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class BranchKinds
{
    public const string Warehouse = "warehouse";
    public const string Branch = "branch";
    public static readonly IReadOnlyList<string> All = [Warehouse, Branch];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class BranchStates
{
    public const string Active = "active";
    public const string OpeningSoon = "opening-soon";
    public const string Paused = "paused";
    public static readonly IReadOnlyList<string> All = [Active, OpeningSoon, Paused];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class TransferStatuses
{
    public const string Requested = "Requested";
    public const string Approved = "Approved";
    public const string InTransit = "In transit";
    public const string Received = "Received";
    public const string Declined = "Declined";
    public static readonly IReadOnlyList<string> All = [Requested, Approved, InTransit, Received, Declined];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class RequisitionStatuses
{
    public const string Pending = "Pending";
    public const string Approved = "Approved";
    public const string Fulfilled = "Fulfilled";
    public const string Rejected = "Rejected";
    public static readonly IReadOnlyList<string> All = [Pending, Approved, Fulfilled, Rejected];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class RequisitionUrgencies
{
    public const string Routine = "Routine";
    public const string Urgent = "Urgent";
    public static readonly IReadOnlyList<string> All = [Routine, Urgent];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class PurchaseOrderStatuses
{
    public const string Draft = "draft";
    public const string Sent = "sent";
    public const string Partial = "partial";
    public const string Received = "received";
    public const string Cancelled = "cancelled";
    public static readonly IReadOnlyList<string> All = [Draft, Sent, Partial, Received, Cancelled];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class SupplierStatuses
{
    public const string Active = "active";
    public const string OnHold = "on-hold";
    public static readonly IReadOnlyList<string> All = [Active, OnHold];
}

public static class PrescriptionStatuses
{
    public const string Pending = "pending";
    public const string Partial = "partial";
    public const string Dispensed = "dispensed";
    public const string Cancelled = "cancelled";
}

public static class ReturnDispositions
{
    public const string Restock = "Restock";
    public const string Quarantine = "Quarantine";
    public const string Destroy = "Destroy";
    public static readonly IReadOnlyList<string> All = [Restock, Quarantine, Destroy];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class RefundMethods
{
    public const string Cash = "Cash";
    public const string OriginalPayment = "Original payment";
    public const string StoreCredit = "Store credit";
    public static readonly IReadOnlyList<string> All = [Cash, OriginalPayment, StoreCredit];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class DispenseReturnReasons
{
    public const string ChangedMind = "Customer changed mind";
    public const string Damaged = "Damaged after sale";
    public const string WrongItem = "Wrong item dispensed";
    public const string Recall = "Recall";
    public const string AdverseReaction = "Adverse reaction";
    public static readonly IReadOnlyList<string> All =
        [ChangedMind, Damaged, WrongItem, Recall, AdverseReaction];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class ControlledSchedules
{
    public const string ScheduleII = "Schedule II";
    public const string ScheduleIV = "Schedule IV";
    public static readonly IReadOnlyList<string> All = [ScheduleII, ScheduleIV];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class ClaimStatuses
{
    public const string Draft = "Draft";
    public const string Submitted = "Submitted";
    public const string InReview = "In review";
    public const string Approved = "Approved";
    public const string PartiallyApproved = "Partially approved";
    public const string Rejected = "Rejected";
    public const string Paid = "Paid";
    public static readonly IReadOnlyList<string> All =
        [Draft, Submitted, InReview, Approved, PartiallyApproved, Rejected, Paid];

    public static bool CanSubmit(string? value) =>
        string.Equals(value, Draft, StringComparison.OrdinalIgnoreCase);

    public static bool CanReview(string? value) =>
        string.Equals(value, Submitted, StringComparison.OrdinalIgnoreCase);

    public static bool CanDecide(string? value) =>
        string.Equals(value, Submitted, StringComparison.OrdinalIgnoreCase) ||
        string.Equals(value, InReview, StringComparison.OrdinalIgnoreCase);

    public static bool CanSettle(string? value) =>
        string.Equals(value, Approved, StringComparison.OrdinalIgnoreCase) ||
        string.Equals(value, PartiallyApproved, StringComparison.OrdinalIgnoreCase);
}

public static class PaymentMethods
{
    public const string Cash = "Cash";
    public const string Card = "Card";
    public const string MobileMoney = "Mobile money";
    public const string BankTransfer = "Bank transfer";
    public const string InsuranceSettlement = "Insurance settlement";
    public static readonly IReadOnlyList<string> All =
        [Cash, Card, MobileMoney, BankTransfer, InsuranceSettlement];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class SupplierPaymentMethods
{
    public const string BankTransfer = "Bank transfer";
    public const string Cheque = "Cheque";
    public const string Telebirr = "Telebirr";
    public static readonly IReadOnlyList<string> All = [BankTransfer, Cheque, Telebirr];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class ExpenseMethods
{
    public const string Cash = "Cash";
    public const string BankTransfer = "Bank transfer";
    public const string Cheque = "Cheque";
    public const string Telebirr = "Telebirr";
    public static readonly IReadOnlyList<string> All = [Cash, BankTransfer, Cheque, Telebirr];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class ExpenseCategories
{
    public const string Rent = "Rent";
    public const string Utilities = "Utilities";
    public const string Salaries = "Salaries";
    public const string Transport = "Transport";
    public const string Supplies = "Supplies";
    public const string Maintenance = "Maintenance";
    public const string Regulatory = "Regulatory";
    public const string Other = "Other";
    public static readonly IReadOnlyList<string> All =
        [Rent, Utilities, Salaries, Transport, Supplies, Maintenance, Regulatory, Other];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class AdjustmentReasons
{
    public const string Breakage = "Breakage";
    public const string Damaged = "Damaged";
    public const string Spilled = "Spilled";
    public const string Expired = "Expired";
    public const string CountCorrection = "Count correction";
    public static readonly IReadOnlyList<string> All =
        [Breakage, Damaged, Spilled, Expired, CountCorrection];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class PurchaseReturnReasons
{
    public const string DamagedInTransit = "Damaged in transit";
    public const string WrongItem = "Wrong item";
    public const string ShortExpiry = "Short expiry";
    public const string ShortQuantity = "Short quantity";
    public const string Recall = "Recall";
    public static readonly IReadOnlyList<string> All =
        [DamagedInTransit, WrongItem, ShortExpiry, ShortQuantity, Recall];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class PurchaseReturnStatuses
{
    public const string Pending = "pending";
    public const string Credited = "credited";
    public const string Cancelled = "cancelled";
}

public static class NotificationKinds
{
    public const string LowStock = "low-stock";
    public const string Expiry = "expiry";
    public const string Claim = "claim";
    public const string Requisition = "requisition";
    public const string Transfer = "transfer";
    public const string Summary = "summary";
    public const string Licence = "licence";
    public const string System = "system";
    public static readonly IReadOnlyList<string> All =
        [LowStock, Expiry, Claim, Requisition, Transfer, Summary, Licence, System];
}

public static class LicenceSubjects
{
    public const string Staff = "staff";
    public const string Branch = "branch";
    public const string Pharmacy = "pharmacy";
}

public static class AuditCategories
{
    public const string Controlled = "controlled";
    public const string Pricing = "pricing";
    public const string WriteOff = "write-off";
    public const string Access = "access";
    public const string Settings = "settings";
    public const string Staff = "staff";
    public const string Finance = "finance";
    public const string Facility = "facility";
    public const string Clinical = "clinical";
    public static readonly IReadOnlyList<string> All =
        [Controlled, Pricing, WriteOff, Access, Settings, Staff, Finance, Facility, Clinical];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class AuditSeverities
{
    public const string Info = "info";
    public const string Warning = "warning";
    public const string Critical = "critical";
    public static readonly IReadOnlyList<string> All = [Info, Warning, Critical];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class DosageForms
{
    public static readonly IReadOnlyList<string> All =
        ["Tablet", "Capsule", "Syrup", "Injection", "Ointment", "Drops", "Inhaler", "Sachet"];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class DrugSchedules
{
    public const string Prescription = "Rx";
    public const string OverTheCounter = "OTC";
    public static readonly IReadOnlyList<string> All = [Prescription, OverTheCounter];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}

public static class RoundingModes
{
    public const string None = "none";
    public const string FiveCents = "0.05";
    public const string TenCents = "0.10";
    public const string FiftyCents = "0.50";
    public const string One = "1";
    public static readonly IReadOnlyList<string> All = [None, FiveCents, TenCents, FiftyCents, One];
    public static bool IsValid(string? value) =>
        value is not null && All.Contains(value, StringComparer.OrdinalIgnoreCase);
}
