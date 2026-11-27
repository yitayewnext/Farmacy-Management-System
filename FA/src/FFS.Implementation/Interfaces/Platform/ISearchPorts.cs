namespace FFS.Implementation.Interfaces.Platform;

public sealed record PatientSearchRow(
    Guid Id,
    string Name,
    string Code,
    string Sex,
    int Age,
    string Phone,
    IReadOnlyList<string> Allergies,
    IReadOnlyList<string> Conditions);

public sealed record PrescriptionSearchRow(
    Guid Id,
    string Number,
    string PatientName,
    string PatientCode,
    string DoctorName,
    string Status,
    string Note,
    DateOnly IssuedAt);

public sealed record MedicineSearchRow(
    Guid Id,
    string Brand,
    string Generic,
    string Strength,
    string Sku,
    string Barcode,
    string Category,
    string Form,
    int ReorderMin,
    int OnHand,
    string SupplierName);

public sealed record SupplierSearchRow(
    Guid Id,
    string Name,
    string ContactPerson,
    string Phone,
    string Email,
    string Tin,
    string Address,
    string Status,
    IReadOnlyList<string> Products);

public sealed record PurchaseOrderSearchRow(
    Guid Id,
    string Number,
    string SupplierName,
    int LineCount,
    string Note,
    string Status,
    DateOnly ExpectedAt,
    string CreatedByName);

public sealed record InvoiceSearchRow(
    Guid Id,
    string Number,
    string CustomerName,
    string CustomerCode,
    string PayerName,
    string Note,
    DateOnly IssuedAt,
    decimal PatientDue,
    decimal Paid,
    DateOnly DueAt,
    bool OnAccount,
    bool Voided);

public sealed record ClaimSearchRow(
    Guid Id,
    string Number,
    string CustomerName,
    string PayerName,
    string InvoiceNumber,
    string PolicyNumber,
    string PolicyPlan,
    string Status,
    string Note);

public sealed record AccountSearchRow(
    Guid Id,
    string Name,
    string Code,
    string Phone,
    string Contact,
    string Type,
    decimal Balance,
    decimal CreditLimit);

public sealed record TransferSearchRow(
    Guid Id,
    string Number,
    string FromBranchName,
    string ToBranchName,
    string Carrier,
    string Status,
    string Note,
    int LineCount,
    IReadOnlyList<string> MedicineLabels);

public sealed record RequisitionSearchRow(
    Guid Id,
    string Number,
    string BranchName,
    string RequestedByName,
    string Status,
    string Urgency,
    string Note,
    IReadOnlyList<string> MedicineLabels);

public interface ISearchQuery
{
    Task<IReadOnlyList<PatientSearchRow>> PatientsAsync(
        string term,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<PrescriptionSearchRow>> PrescriptionsAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<MedicineSearchRow>> MedicinesAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<SupplierSearchRow>> SuppliersAsync(
        string term,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<PurchaseOrderSearchRow>> PurchaseOrdersAsync(
        string term,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<InvoiceSearchRow>> InvoicesAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ClaimSearchRow>> ClaimsAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<AccountSearchRow>> AccountsAsync(
        string term,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<TransferSearchRow>> TransfersAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<RequisitionSearchRow>> RequisitionsAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default);
}
