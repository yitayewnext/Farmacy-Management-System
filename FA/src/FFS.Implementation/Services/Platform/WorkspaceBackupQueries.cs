using System.Reflection;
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
        // Dependents are read before the records they point to. Without locking the counter out, that keeps
        // every reference in the file resolvable when something is saved while the export runs.
        var sections = new List<WorkspaceBackupSection>();
        foreach (var type in BackupTables.PrincipalsFirst(db.Model).Reverse())
        {
            sections.Add(new WorkspaceBackupSection(
                type.ClrType.Name,
                await (Task<IReadOnlyList<object>>)RowsMethod
                    .MakeGenericMethod(type.ClrType)
                    .Invoke(null, [db, BackupTables.Columns(type), cancellationToken])!));
        }

        return sections;
    }

    private static readonly MethodInfo RowsMethod =
        typeof(WorkspaceBackupQuery).GetMethod(nameof(RowsAsync), BindingFlags.NonPublic | BindingFlags.Static)!;

    private static async Task<IReadOnlyList<object>> RowsAsync<T>(
        FFSDbContext db,
        IReadOnlyList<PropertyInfo> columns,
        CancellationToken cancellationToken) where T : class
    {
        var rows = await db.Set<T>().AsNoTracking().ToListAsync(cancellationToken);
        return rows.Select(object (row) => columns.ToDictionary(x => x.Name, x => x.GetValue(row))).ToList();
    }
}
