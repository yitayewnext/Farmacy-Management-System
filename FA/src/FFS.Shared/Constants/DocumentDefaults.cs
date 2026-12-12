using System.Globalization;

namespace FFS.Shared.Constants;

public sealed record DocumentSequenceDefault(string Name, string Prefix, int Start, int Padding);

public static class DocumentDefaults
{
    public const string Invoice = "Invoice";
    public const string Receipt = "Receipt";
    public const string PurchaseOrder = "PurchaseOrder";
    public const string GoodsReceipt = "GoodsReceipt";
    public const string Claim = "Claim";
    public const string Prescription = "Prescription";
    public const string Dispense = "Dispense";
    public const string DispenseReturn = "DispenseReturn";
    public const string PurchaseReturn = "PurchaseReturn";
    public const string Expense = "Expense";
    public const string Payment = "Payment";
    public const string SupplierPayment = "SupplierPayment";
    public const string ZReport = "ZReport";
    public const string Shift = "Shift";
    public const string Staff = "Staff";
    public const string Patient = "Patient";
    public const string Doctor = "Doctor";
    public const string Payer = "Payer";
    public const string Policy = "Policy";
    public const string Account = "Account";
    public const string Supplier = "Supplier";
    public const string StockCount = "StockCount";
    public const string StockAdjustment = "StockAdjustment";
    public const string Transfer = "Transfer";
    public const string Requisition = "Requisition";
    public const string InvoiceReturn = "InvoiceReturn";

    private static readonly IReadOnlyDictionary<string, DocumentSequenceDefault> Defaults =
        new Dictionary<string, DocumentSequenceDefault>(StringComparer.OrdinalIgnoreCase)
        {
            [Invoice] = new(Invoice, "INV-{year}-", 1, 4),
            [Receipt] = new(Receipt, "RCT-{year}-", 1, 4),
            [PurchaseOrder] = new(PurchaseOrder, "PO-{year}-", 1, 4),
            [GoodsReceipt] = new(GoodsReceipt, "GRN-{year}-", 1, 4),
            [Claim] = new(Claim, "CLM-{year}-", 1, 4),
            [Prescription] = new(Prescription, "RX-{year}-", 1, 4),
            [Dispense] = new(Dispense, "DSP-{year}-", 1, 4),
            [DispenseReturn] = new(DispenseReturn, "DRN-{year}-", 1, 4),
            [PurchaseReturn] = new(PurchaseReturn, "PRT-{year}-", 1, 4),
            [Expense] = new(Expense, "EXP-{year}-", 1, 4),
            [Payment] = new(Payment, "PMT-{year}-", 1, 4),
            [SupplierPayment] = new(SupplierPayment, "SPY-{year}-", 1, 4),
            [ZReport] = new(ZReport, "Z-{year}-", 1, 4),
            [Shift] = new(Shift, "SHF-", 1, 4),
            [Staff] = new(Staff, "STF-", 1, 3),
            [Patient] = new(Patient, "PAT-", 1, 4),
            [Doctor] = new(Doctor, "DOC-", 1, 3),
            [Payer] = new(Payer, "PAY-", 1, 3),
            [Policy] = new(Policy, "POL-{year}-", 1, 4),
            [Account] = new(Account, "ACC-", 1001, 4),
            [Supplier] = new(Supplier, "SUP-", 1, 3),
            [StockCount] = new(StockCount, "CNT-{year}-", 1, 5),
            [StockAdjustment] = new(StockAdjustment, "ADJ-", 1, 4),
            [Transfer] = new(Transfer, "TRF-{year}-", 1, 4),
            [Requisition] = new(Requisition, "REQ-{year}-", 1, 4),
            [InvoiceReturn] = new(InvoiceReturn, "SRN-{year}-", 1, 4)
        };

    public static DocumentSequenceDefault Find(string name)
    {
        var value = FindTemplate(name);
        return value with { Prefix = ResolvePrefix(value.Prefix) };
    }

    public static DocumentSequenceDefault FindTemplate(string name)
    {
        if (Defaults.TryGetValue(name, out var value))
        {
            return value;
        }

        throw new ArgumentOutOfRangeException(nameof(name), name, "Unknown document sequence.");
    }

    public static string ResolvePrefix(string prefix) =>
        prefix.Replace("{year}", DateTime.UtcNow.Year.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal);
}

public static class AppDefaults
{
    public const decimal VatRate = 15m;
    public const string Currency = "Br";
    public const string Rounding = RoundingModes.None;
    public const string ReceiptFooter =
        "Thank you for choosing FFS. Dispensed medicines cannot be returned.";
    public const int SessionTimeoutMinutes = 30;
    public const int LicenseWarningDays = 60;
    public const decimal DrawerTolerance = 20m;
    public const int DefaultSettlementDays = 30;
    public const int DefaultLeadTimeDays = 7;
    public const int MaxFailedLogins = 5;
    public const int LockoutMinutes = 15;
    public const int ActivationLinkDays = 7;
    public const int TwoFactorRecoveryCodeCount = 8;
}
