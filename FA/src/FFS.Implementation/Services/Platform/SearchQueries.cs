using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Platform;

public sealed class SearchQuery(FFSDbContext db) : ISearchQuery
{
    private const int MaxCandidates = 500;

    public async Task<IReadOnlyList<PatientSearchRow>> PatientsAsync(
        string term,
        CancellationToken cancellationToken = default)
    {
        var patients = await db.Patients
            .AsNoTracking()
            .Include(x => x.Allergies)
            .Include(x => x.Conditions)
            .Where(x =>
                !x.IsArchived &&
                (x.Name.ToLower().Contains(term) ||
                 x.Code.ToLower().Contains(term) ||
                 x.Phone.ToLower().Contains(term)))
            .OrderBy(x => x.Name)
            .Take(MaxCandidates)
            .ToListAsync(cancellationToken);

        return patients
            .Select(patient => new PatientSearchRow(
                patient.Id,
                patient.Name,
                patient.Code,
                patient.Sex,
                patient.Age,
                patient.Phone,
                patient.Allergies.Select(x => x.Name).ToList(),
                patient.Conditions.Select(x => x.Name).ToList()))
            .ToList();
    }

    public async Task<IReadOnlyList<PrescriptionSearchRow>> PrescriptionsAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Prescriptions
            .AsNoTracking()
            .Include(x => x.Patient)
            .Include(x => x.Doctor)
            .Where(x =>
                x.Number.ToLower().Contains(term) ||
                x.Patient.Name.ToLower().Contains(term) ||
                x.Doctor.Name.ToLower().Contains(term));

        if (branchId is { } scope)
        {
            query = query.Where(x => x.BranchId == scope);
        }

        return await query
            .OrderByDescending(x => x.IssuedAt)
            .Take(MaxCandidates)
            .Select(x => new PrescriptionSearchRow(
                x.Id,
                x.Number,
                x.Patient.Name,
                x.Patient.Code,
                x.Doctor.Name,
                x.Status,
                x.Note,
                x.IssuedAt))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<MedicineSearchRow>> MedicinesAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var medicines = await db.Medicines
            .AsNoTracking()
            .Where(x =>
                !x.IsArchived &&
                (x.Brand.ToLower().Contains(term) ||
                 x.Generic.ToLower().Contains(term) ||
                 x.Strength.ToLower().Contains(term) ||
                 x.Sku.ToLower().Contains(term) ||
                 x.Barcode.ToLower().Contains(term) ||
                 x.Category.ToLower().Contains(term) ||
                 x.Form.ToLower().Contains(term)))
            .OrderBy(x => x.Brand)
            .Take(MaxCandidates)
            .ToListAsync(cancellationToken);

        var onHandQuery = db.Batches
            .AsNoTracking()
            .Where(x => branchId == null || x.BranchId == branchId);

        var onHand = await onHandQuery
            .GroupBy(x => x.MedicineId)
            .Select(group => new { MedicineId = group.Key, Units = group.Sum(x => x.QuantityOnHand) })
            .ToDictionaryAsync(x => x.MedicineId, x => x.Units, cancellationToken);

        var supplierIds = medicines
            .Where(x => x.PreferredSupplierId is not null)
            .Select(x => x.PreferredSupplierId!.Value)
            .Distinct()
            .ToList();

        Dictionary<Guid, string> suppliers = supplierIds.Count == 0
            ? new()
            : await db.Suppliers
                .AsNoTracking()
                .Where(x => supplierIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);

        return medicines
            .Select(medicine => new MedicineSearchRow(
                medicine.Id,
                medicine.Brand,
                medicine.Generic,
                medicine.Strength,
                medicine.Sku,
                medicine.Barcode,
                medicine.Category,
                medicine.Form,
                medicine.ReorderMin,
                onHand.GetValueOrDefault(medicine.Id),
                medicine.PreferredSupplierId is { } supplierId
                    ? suppliers.GetValueOrDefault(supplierId, string.Empty)
                    : string.Empty))
            .ToList();
    }

    public async Task<IReadOnlyList<SupplierSearchRow>> SuppliersAsync(
        string term,
        CancellationToken cancellationToken = default)
    {
        var suppliers = await db.Suppliers
            .AsNoTracking()
            .Where(x =>
                !x.IsArchived &&
                (x.Name.ToLower().Contains(term) ||
                 x.ContactPerson.ToLower().Contains(term) ||
                 x.Phone.ToLower().Contains(term) ||
                 x.Email.ToLower().Contains(term) ||
                 x.Tin.ToLower().Contains(term) ||
                 x.Address.ToLower().Contains(term)))
            .OrderBy(x => x.Name)
            .Take(MaxCandidates)
            .ToListAsync(cancellationToken);

        var ids = suppliers.Select(x => x.Id).ToList();
        var catalog = await db.SupplierCatalog
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Where(x => ids.Contains(x.SupplierId))
            .ToListAsync(cancellationToken);

        var catalogBySupplier = catalog
            .GroupBy(x => x.SupplierId)
            .ToDictionary(
                group => group.Key,
                group => (IReadOnlyList<string>)group
                    .Select(x => Label(x.Medicine.Brand, x.Medicine.Strength))
                    .Distinct()
                    .ToList());

        return suppliers
            .Select(supplier => new SupplierSearchRow(
                supplier.Id,
                supplier.Name,
                supplier.ContactPerson,
                supplier.Phone,
                supplier.Email,
                supplier.Tin,
                supplier.Address,
                supplier.Status,
                catalogBySupplier.GetValueOrDefault(supplier.Id, [])))
            .ToList();
    }

    public async Task<IReadOnlyList<PurchaseOrderSearchRow>> PurchaseOrdersAsync(
        string term,
        CancellationToken cancellationToken = default)
    {
        var orders = await db.PurchaseOrders
            .AsNoTracking()
            .Include(x => x.Supplier)
            .Include(x => x.Lines)
            .Where(x =>
                x.Number.ToLower().Contains(term) ||
                x.Supplier.Name.ToLower().Contains(term) ||
                x.Note.ToLower().Contains(term))
            .OrderByDescending(x => x.CreatedAt)
            .Take(MaxCandidates)
            .ToListAsync(cancellationToken);

        var creatorIds = orders
            .Where(x => x.CreatedByUserId is not null)
            .Select(x => x.CreatedByUserId!.Value)
            .Distinct()
            .ToList();

        Dictionary<Guid, string> creators = creatorIds.Count == 0
            ? new()
            : await db.Users
                .AsNoTracking()
                .Where(x => creatorIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);

        return orders
            .Select(order => new PurchaseOrderSearchRow(
                order.Id,
                order.Number,
                order.Supplier.Name,
                order.Lines.Count,
                order.Note,
                order.Status,
                order.ExpectedAt,
                order.CreatedByUserId is { } createdById
                    ? creators.GetValueOrDefault(createdById, string.Empty)
                    : string.Empty))
            .ToList();
    }

    public async Task<IReadOnlyList<InvoiceSearchRow>> InvoicesAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Invoices
            .AsNoTracking()
            .Include(x => x.Customer)
            .Include(x => x.Payer)
            .Where(x =>
                x.Number.ToLower().Contains(term) ||
                x.CustomerName.ToLower().Contains(term) ||
                x.Note.ToLower().Contains(term) ||
                (x.Customer != null && x.Customer.Code.ToLower().Contains(term)) ||
                (x.Payer != null && x.Payer.Name.ToLower().Contains(term)));

        if (branchId is { } scope)
        {
            query = query.Where(x => x.BranchId == scope);
        }

        return await query
            .OrderByDescending(x => x.IssuedAt)
            .Take(MaxCandidates)
            .Select(x => new InvoiceSearchRow(
                x.Id,
                x.Number,
                x.CustomerName,
                x.Customer != null ? x.Customer.Code : string.Empty,
                x.Payer != null ? x.Payer.Name : string.Empty,
                x.Note,
                x.IssuedAt,
                x.PatientDue,
                x.Paid,
                x.DueAt,
                x.OnAccount,
                x.VoidedAt != null))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<ClaimSearchRow>> ClaimsAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.Claims
            .AsNoTracking()
            .Include(x => x.Invoice)
            .Include(x => x.Payer)
            .Include(x => x.Policy)
            .Include(x => x.Customer)
            .Where(x =>
                x.Number.ToLower().Contains(term) ||
                x.Status.ToLower().Contains(term) ||
                x.Note.ToLower().Contains(term) ||
                x.Payer.Name.ToLower().Contains(term) ||
                x.Invoice.Number.ToLower().Contains(term) ||
                (x.Policy != null && x.Policy.Number.ToLower().Contains(term)));

        if (branchId is { } scope)
        {
            query = query.Where(x => x.Invoice.BranchId == scope);
        }

        return await query
            .OrderByDescending(x => x.CreatedAt)
            .Take(MaxCandidates)
            .Select(x => new ClaimSearchRow(
                x.Id,
                x.Number,
                x.Customer != null ? x.Customer.Name : x.Invoice.CustomerName,
                x.Payer.Name,
                x.Invoice.Number,
                x.Policy != null ? x.Policy.Number : string.Empty,
                x.Policy != null ? x.Policy.Plan : string.Empty,
                x.Status,
                x.Note))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<AccountSearchRow>> AccountsAsync(
        string term,
        CancellationToken cancellationToken = default)
    {
        return await db.CustomerAccounts
            .AsNoTracking()
            .Where(x =>
                !x.IsArchived &&
                (x.Name.ToLower().Contains(term) ||
                 x.Code.ToLower().Contains(term) ||
                 x.Phone.ToLower().Contains(term) ||
                 x.Contact.ToLower().Contains(term) ||
                 x.Type.ToLower().Contains(term)))
            .OrderBy(x => x.Name)
            .Take(MaxCandidates)
            .Select(x => new AccountSearchRow(
                x.Id,
                x.Name,
                x.Code,
                x.Phone,
                x.Contact,
                x.Type,
                x.Balance,
                x.CreditLimit))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<TransferSearchRow>> TransfersAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var query = db.StockTransfers
            .AsNoTracking()
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .Where(x =>
                x.Number.ToLower().Contains(term) ||
                x.Carrier.ToLower().Contains(term) ||
                x.Status.ToLower().Contains(term) ||
                x.Note.ToLower().Contains(term) ||
                x.Lines.Any(line =>
                    line.Medicine.Brand.ToLower().Contains(term) ||
                    line.Medicine.Generic.ToLower().Contains(term)));

        if (branchId is { } scope)
        {
            query = query.Where(x => x.FromBranchId == scope || x.ToBranchId == scope);
        }

        var transfers = await query
            .OrderByDescending(x => x.CreatedAt)
            .Take(MaxCandidates)
            .ToListAsync(cancellationToken);

        var branchIds = transfers
            .SelectMany(x => new[] { x.FromBranchId, x.ToBranchId })
            .Distinct()
            .ToList();

        Dictionary<Guid, string> branches = branchIds.Count == 0
            ? new()
            : await db.Branches
                .AsNoTracking()
                .Where(x => branchIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);

        return transfers
            .Select(transfer => new TransferSearchRow(
                transfer.Id,
                transfer.Number,
                branches.GetValueOrDefault(transfer.FromBranchId, "Unknown branch"),
                branches.GetValueOrDefault(transfer.ToBranchId, "Unknown branch"),
                transfer.Carrier,
                transfer.Status,
                transfer.Note,
                transfer.Lines.Count,
                transfer.Lines
                    .Select(line => Label(line.Medicine.Brand, line.Medicine.Strength))
                    .ToList()))
            .ToList();
    }

    public async Task<IReadOnlyList<RequisitionSearchRow>> RequisitionsAsync(
        string term,
        Guid? branchId,
        CancellationToken cancellationToken = default)
    {
        var branchIds = await db.Branches
            .AsNoTracking()
            .Where(x => x.Name.ToLower().Contains(term) || x.Code.ToLower().Contains(term))
            .Select(x => x.Id)
            .ToListAsync(cancellationToken);

        var query = db.Requisitions
            .AsNoTracking()
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .Where(x =>
                x.Number.ToLower().Contains(term) ||
                x.Note.ToLower().Contains(term) ||
                x.Status.ToLower().Contains(term) ||
                x.Urgency.ToLower().Contains(term) ||
                branchIds.Contains(x.BranchId) ||
                x.Lines.Any(line =>
                    line.Medicine.Brand.ToLower().Contains(term) ||
                    line.Medicine.Generic.ToLower().Contains(term)));

        if (branchId is { } scope)
        {
            query = query.Where(x => x.BranchId == scope);
        }

        var requisitions = await query
            .OrderByDescending(x => x.CreatedAt)
            .Take(MaxCandidates)
            .ToListAsync(cancellationToken);

        var requisitionBranchIds = requisitions.Select(x => x.BranchId).Distinct().ToList();
        Dictionary<Guid, string> branches = requisitionBranchIds.Count == 0
            ? new()
            : await db.Branches
                .AsNoTracking()
                .Where(x => requisitionBranchIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);

        var requesterIds = requisitions.Select(x => x.RequestedByUserId).Distinct().ToList();
        Dictionary<Guid, string> requesters = requesterIds.Count == 0
            ? new()
            : await db.Users
                .AsNoTracking()
                .Where(x => requesterIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);

        return requisitions
            .Select(requisition => new RequisitionSearchRow(
                requisition.Id,
                requisition.Number,
                branches.GetValueOrDefault(requisition.BranchId, "Unknown branch"),
                requesters.GetValueOrDefault(requisition.RequestedByUserId, "Unknown staff"),
                requisition.Status,
                requisition.Urgency,
                requisition.Note,
                requisition.Lines
                    .Select(line => Label(line.Medicine.Brand, line.Medicine.Strength))
                    .ToList()))
            .ToList();
    }

    private static string Label(string brand, string strength) =>
        string.Join(' ', new[] { brand, strength }.Where(value => !string.IsNullOrWhiteSpace(value)));
}
