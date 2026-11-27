using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Platform;

public sealed class WorkspaceBackupQuery(FFSDbContext db) : IWorkspaceBackupQuery
{
    public async Task<IReadOnlyList<(string Label, int Count)>> CountsAsync(
        CancellationToken cancellationToken = default) =>
    [
        ("Medicines", await db.Medicines.CountAsync(cancellationToken)),
        ("Batches", await db.Batches.CountAsync(cancellationToken)),
        ("Stock adjustments", await db.StockAdjustments.CountAsync(cancellationToken)),
        ("Branches", await db.Branches.CountAsync(cancellationToken)),
        ("Stock transfers", await db.StockTransfers.CountAsync(cancellationToken)),
        ("Requisitions", await db.Requisitions.CountAsync(cancellationToken)),
        ("Suppliers", await db.Suppliers.CountAsync(cancellationToken)),
        ("Purchase orders", await db.PurchaseOrders.CountAsync(cancellationToken)),
        ("Goods receipts", await db.GoodsReceipts.CountAsync(cancellationToken)),
        ("Purchase returns", await db.PurchaseReturns.CountAsync(cancellationToken)),
        ("Payers", await db.Payers.CountAsync(cancellationToken)),
        ("Policies", await db.Policies.CountAsync(cancellationToken)),
        ("Claims", await db.Claims.CountAsync(cancellationToken)),
        ("Invoices", await db.Invoices.CountAsync(cancellationToken)),
        ("Payments", await db.Payments.CountAsync(cancellationToken)),
        ("Customer accounts", await db.CustomerAccounts.CountAsync(cancellationToken)),
        ("Chronic medications", await db.ChronicMedications.CountAsync(cancellationToken)),
        ("Expenses", await db.Expenses.CountAsync(cancellationToken)),
        ("Supplier payments", await db.SupplierPayments.CountAsync(cancellationToken)),
        ("Day closes", await db.DayCloses.CountAsync(cancellationToken)),
        ("Doctors", await db.Doctors.CountAsync(cancellationToken)),
        ("Patients", await db.Patients.CountAsync(cancellationToken)),
        ("Prescriptions", await db.Prescriptions.CountAsync(cancellationToken)),
        ("Dispense records", await db.Dispenses.CountAsync(cancellationToken)),
        ("Controlled register", await db.ControlledRegister.CountAsync(cancellationToken)),
        ("Dispense returns", await db.DispenseReturns.CountAsync(cancellationToken)),
        ("Staff", await db.Users.CountAsync(cancellationToken)),
        ("Roles", SystemRoles.All.Count),
        ("Cash shifts", await db.Shifts.CountAsync(cancellationToken))
    ];

    public async Task<IReadOnlyList<WorkspaceBackupSection>> SectionsAsync(
        CancellationToken cancellationToken = default)
    {
        var sections = new List<WorkspaceBackupSection>
        {
            Section("Medicines",
                await db.Medicines.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Batches",
                await db.Batches.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Stock adjustments",
                await db.StockAdjustments.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Branches",
                await db.Branches.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Stock transfers",
                await db.StockTransfers
                    .AsNoTracking()
                    .Include(x => x.Lines)
                    .ThenInclude(x => x.Allocations)
                    .ToListAsync(cancellationToken)),
            Section("Requisitions",
                await db.Requisitions
                    .AsNoTracking()
                    .Include(x => x.Lines)
                    .ToListAsync(cancellationToken)),
            Section("Suppliers",
                await db.Suppliers
                    .AsNoTracking()
                    .Include(x => x.Catalog)
                    .ToListAsync(cancellationToken)),
            Section("Purchase orders",
                await db.PurchaseOrders
                    .AsNoTracking()
                    .Include(x => x.Lines)
                    .ToListAsync(cancellationToken)),
            Section("Goods receipts",
                await db.GoodsReceipts
                    .AsNoTracking()
                    .Include(x => x.Lines)
                    .ToListAsync(cancellationToken)),
            Section("Purchase returns",
                await db.PurchaseReturns.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Payers",
                await db.Payers.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Policies",
                await db.Policies.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Claims",
                await db.Claims.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Invoices",
                await db.Invoices
                    .AsNoTracking()
                    .Include(x => x.Lines)
                    .Include(x => x.StockAllocations)
                    .ToListAsync(cancellationToken)),
            Section("Payments",
                await db.Payments
                    .AsNoTracking()
                    .Include(x => x.Allocations)
                    .ToListAsync(cancellationToken)),
            Section("Customer accounts",
                await db.CustomerAccounts.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Chronic medications",
                await db.ChronicMedications.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Expenses",
                await db.Expenses.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Supplier payments",
                await db.SupplierPayments.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Day closes",
                await db.DayCloses.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Doctors",
                await db.Doctors.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Patients",
                await db.Patients
                    .AsNoTracking()
                    .Include(x => x.Allergies)
                    .Include(x => x.Conditions)
                    .ToListAsync(cancellationToken)),
            Section("Prescriptions",
                await db.Prescriptions
                    .AsNoTracking()
                    .Include(x => x.Lines)
                    .ToListAsync(cancellationToken)),
            Section("Dispense records",
                await db.Dispenses
                    .AsNoTracking()
                    .Include(x => x.Lines)
                    .ToListAsync(cancellationToken)),
            Section("Controlled register",
                await db.ControlledRegister.AsNoTracking().ToListAsync(cancellationToken)),
            Section("Dispense returns",
                await db.DispenseReturns.AsNoTracking().ToListAsync(cancellationToken))
        };

        var staff = await db.Users
            .AsNoTracking()
            .Select(user => new
            {
                user.Id,
                user.Code,
                user.Name,
                user.Email,
                user.Phone,
                user.RoleCode,
                user.BranchId,
                user.Status,
                user.LicenseNumber,
                user.LicenseExpiresAt,
                user.StartedAt,
                user.Note,
                user.TwoFactorEnabled,
                user.LastActiveAt,
                user.CreatedAt
            })
            .ToListAsync(cancellationToken);
        sections.Add(Section("Staff", staff));

        var roles = SystemRoles.All
            .Select(role => new
            {
                role.Code,
                role.Name,
                role.Rank,
                role.Scope,
                role.Description,
                Permissions = RolePermissionMatrix.For(role.Code)
            })
            .ToList();
        sections.Add(Section("Roles", roles));

        sections.Add(Section("Cash shifts",
            await db.Shifts.AsNoTracking().ToListAsync(cancellationToken)));

        return sections;
    }

    private static WorkspaceBackupSection Section<T>(string label, IReadOnlyList<T> records) =>
        new(label, records.Cast<object>().ToList());
}
