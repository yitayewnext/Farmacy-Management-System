using FFS.Infrastructure.Models.Auth;
using FFS.Infrastructure.Models.Billing;
using FFS.Infrastructure.Models.Branches;
using FFS.Infrastructure.Models;
using FFS.Infrastructure.Models.Core;
using FFS.Infrastructure.Models.Dispensing;
using FFS.Infrastructure.Models.Finance;
using FFS.Infrastructure.Models.Inventory;
using FFS.Infrastructure.Models.Platform;
using FFS.Infrastructure.Models.Procurement;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace FFS.Infrastructure.DataContexts;

public sealed class FFSDbContext(DbContextOptions<FFSDbContext> options)
    : DbContext(options)
{
    /// <summary>Saves records exactly as given, without stamping audit fields or versions. For restoring a backup.</summary>
    public bool PreserveAuditFields { get; set; }

    public DbSet<AppUser> Users => Set<AppUser>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<TwoFactorRecoveryCode> RecoveryCodes => Set<TwoFactorRecoveryCode>();
    public DbSet<Branch> Branches => Set<Branch>();
    public DbSet<StaffShift> Shifts => Set<StaffShift>();
    public DbSet<OrganizationSettings> Settings => Set<OrganizationSettings>();
    public DbSet<UserPreference> UserPreferences => Set<UserPreference>();
    public DbSet<NotificationRead> NotificationReads => Set<NotificationRead>();
    public DbSet<RegistrationRequest> RegistrationRequests => Set<RegistrationRequest>();
    public DbSet<RolePermissionOverride> RolePermissionOverrides => Set<RolePermissionOverride>();
    public DbSet<DocumentSequence> DocumentSequences => Set<DocumentSequence>();

    public DbSet<Medicine> Medicines => Set<Medicine>();
    public DbSet<Batch> Batches => Set<Batch>();
    public DbSet<StockCount> StockCounts => Set<StockCount>();
    public DbSet<StockAdjustment> StockAdjustments => Set<StockAdjustment>();

    public DbSet<StockTransfer> StockTransfers => Set<StockTransfer>();
    public DbSet<StockTransferLine> StockTransferLines => Set<StockTransferLine>();
    public DbSet<StockTransferAllocation> StockTransferAllocations => Set<StockTransferAllocation>();
    public DbSet<Requisition> Requisitions => Set<Requisition>();
    public DbSet<RequisitionLine> RequisitionLines => Set<RequisitionLine>();

    public DbSet<Supplier> Suppliers => Set<Supplier>();
    public DbSet<SupplierCatalogEntry> SupplierCatalog => Set<SupplierCatalogEntry>();
    public DbSet<PurchaseOrder> PurchaseOrders => Set<PurchaseOrder>();
    public DbSet<PurchaseOrderLine> PurchaseOrderLines => Set<PurchaseOrderLine>();
    public DbSet<GoodsReceipt> GoodsReceipts => Set<GoodsReceipt>();
    public DbSet<GoodsReceiptLine> GoodsReceiptLines => Set<GoodsReceiptLine>();
    public DbSet<PurchaseReturn> PurchaseReturns => Set<PurchaseReturn>();

    public DbSet<Doctor> Doctors => Set<Doctor>();
    public DbSet<Patient> Patients => Set<Patient>();
    public DbSet<PatientAllergy> PatientAllergies => Set<PatientAllergy>();
    public DbSet<PatientCondition> PatientConditions => Set<PatientCondition>();
    public DbSet<Prescription> Prescriptions => Set<Prescription>();
    public DbSet<PrescriptionLine> PrescriptionLines => Set<PrescriptionLine>();
    public DbSet<Dispense> Dispenses => Set<Dispense>();
    public DbSet<DispenseLine> DispenseLines => Set<DispenseLine>();
    public DbSet<ControlledEntry> ControlledRegister => Set<ControlledEntry>();
    public DbSet<DispenseReturn> DispenseReturns => Set<DispenseReturn>();

    public DbSet<Payer> Payers => Set<Payer>();
    public DbSet<Policy> Policies => Set<Policy>();
    public DbSet<Claim> Claims => Set<Claim>();
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<InvoiceLine> InvoiceLines => Set<InvoiceLine>();
    public DbSet<InvoiceStockAllocation> InvoiceStockAllocations => Set<InvoiceStockAllocation>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<PaymentAllocation> PaymentAllocations => Set<PaymentAllocation>();
    public DbSet<InvoiceReturn> InvoiceReturns => Set<InvoiceReturn>();
    public DbSet<CustomerAccount> CustomerAccounts => Set<CustomerAccount>();
    public DbSet<ChronicMedication> ChronicMedications => Set<ChronicMedication>();

    public DbSet<Expense> Expenses => Set<Expense>();
    public DbSet<SupplierPayment> SupplierPayments => Set<SupplierPayment>();
    public DbSet<DayClose> DayCloses => Set<DayClose>();

    public DbSet<AuditEntry> AuditEntries => Set<AuditEntry>();
    public DbSet<LoginEvent> LoginEvents => Set<LoginEvent>();
    public DbSet<StoredFile> StoredFiles => Set<StoredFile>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<JobRun> JobRuns => Set<JobRun>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<decimal>().HavePrecision(18, 2);
        base.ConfigureConventions(configurationBuilder);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(FFSDbContext).Assembly);

        var sqlite = Database.ProviderName == "Microsoft.EntityFrameworkCore.Sqlite";
        var utcTicks = new ValueConverter<DateTimeOffset, long>(
            timestamp => timestamp.UtcTicks, ticks => new DateTimeOffset(ticks, TimeSpan.Zero));

        foreach (var entityType in modelBuilder.Model.GetEntityTypes())
        {
            if (sqlite)
            {
                foreach (var property in entityType.GetProperties().Where(property =>
                    (Nullable.GetUnderlyingType(property.ClrType) ?? property.ClrType) == typeof(DateTimeOffset)))
                {
                    property.SetValueConverter(utcTicks);
                }
            }

            var version = entityType.FindProperty(nameof(IVersioned.Version));
            if (version is not null)
            {
                version.IsConcurrencyToken = true;
            }
        }
    }
}
