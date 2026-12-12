using FFS.Implementation.Interfaces;
using FFS.Implementation.Services.Common;
using FFS.Implementation.Interfaces.Auth;
using FFS.Implementation.Interfaces.Billing;
using FFS.Implementation.Interfaces.Branches;
using FFS.Implementation.Interfaces.Common;
using FFS.Implementation.Interfaces.Core;
using FFS.Implementation.Interfaces.Dispensing;
using FFS.Implementation.Interfaces.Finance;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Implementation.Interfaces.Jobs;
using FFS.Implementation.Interfaces.Platform;
using FFS.Implementation.Interfaces.Procurement;
using FFS.Implementation.Services.Auth;
using FFS.Implementation.Services.Billing;
using FFS.Implementation.Services.Branches;
using FFS.Implementation.Services.Core;
using FFS.Implementation.Services.Dispensing;
using FFS.Implementation.Services.Finance;
using FFS.Implementation.Services.Inventory;
using FFS.Implementation.Services.Jobs;
using FFS.Implementation.Services.Platform;
using FFS.Implementation.Services.Procurement;
using FFS.Implementation.Validators.Auth;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace FFS.Implementation;

public static class DependencyInjection
{
    public static IServiceCollection AddFFSApplication(this IServiceCollection services)
    {
        services.AddScoped<IAuditWriter, AuditWriter>();
        services.AddScoped<IDocumentNumberGenerator, DocumentNumberGenerator>();

        services.AddScoped<IAuthService, AuthService>();

        services.AddScoped<IStaffService, StaffService>();
        services.AddScoped<IRoleService, RoleService>();
        services.AddScoped<IShiftService, ShiftService>();
        services.AddScoped<IBranchService, BranchService>();
        services.AddScoped<ISettingsService, SettingsService>();

        services.AddScoped<IInventoryService, InventoryService>();
        services.AddScoped<IStockCountService, StockCountService>();
        services.AddScoped<IBranchOperationsService, BranchOperationsService>();
        services.AddScoped<IProcurementService, ProcurementService>();
        services.AddScoped<IDispensingService, DispensingService>();
        services.AddScoped<IBillingService, BillingService>();
        services.AddScoped<IFinanceService, FinanceService>();

        services.AddScoped<IAuditService, AuditService>();
        services.AddScoped<INotificationService, NotificationService>();
        services.AddScoped<IReportService, ReportService>();
        services.AddScoped<IReportExportService, ReportExportService>();
        services.AddScoped<IDashboardService, DashboardService>();
        services.AddScoped<IFileService, FileService>();
        services.AddScoped<ISearchService, SearchService>();
        services.AddScoped<IBackupService, BackupService>();
        services.AddScoped<IImportService, ImportService>();

        services.AddSingleton<IJobLedger, JobLedger>();
        services.AddSingleton<ISmsSender, DisabledSmsSender>();
        services.AddScoped<IJobStore, JobStore>();
        services.AddScoped<IJobService, JobService>();
        services.AddScoped<IScheduledJob, AlertScanJob>();
        services.AddScoped<IScheduledJob, BackupJob>();
        services.AddScoped<IScheduledJob, RetentionJob>();
        services.AddScoped<IScheduledJob, DailySummaryJob>();
        services.AddScoped<IScheduledJob, WeeklyReportJob>();

        services.AddScoped<IUnitOfWork, UnitOfWork>();

        services.AddScoped<IUserAccountRepository, UserAccountRepository>();
        services.AddScoped<IBranchRepository, BranchRepository>();
        services.AddScoped<IShiftRepository, ShiftRepository>();
        services.AddScoped<IRolePermissionRepository, RolePermissionRepository>();
        services.AddScoped<ISettingsRepository, SettingsRepository>();
        services.AddScoped<IUserPreferenceRepository, UserPreferenceRepository>();
        services.AddScoped<IRegistrationRequestRepository, RegistrationRequestRepository>();
        services.AddScoped<IDocumentSequenceRepository, DocumentSequenceRepository>();
        services.AddScoped<IAuditEntryRepository, AuditEntryRepository>();
        services.AddScoped<IStoredFileRepository, StoredFileRepository>();
        services.AddScoped<INotificationReadRepository, NotificationReadRepository>();
        services.AddScoped<INotificationFeedQuery, NotificationFeedQuery>();
        services.AddScoped<ISearchQuery, SearchQuery>();
        services.AddScoped<IReportQuery, ReportQuery>();
        services.AddScoped<IWorkspaceBackupQuery, WorkspaceBackupQuery>();
        services.AddScoped<IWorkspaceRestore, WorkspaceRestore>();

        services.AddScoped<IMedicineRepository, MedicineRepository>();
        services.AddScoped<IBatchRepository, BatchRepository>();
        services.AddScoped<IStockAdjustmentRepository, StockAdjustmentRepository>();

        services.AddScoped<IStockTransferRepository, StockTransferRepository>();
        services.AddScoped<IRequisitionRepository, RequisitionRepository>();

        services.AddScoped<ISupplierRepository, SupplierRepository>();
        services.AddScoped<IPurchaseOrderRepository, PurchaseOrderRepository>();
        services.AddScoped<IGoodsReceiptRepository, GoodsReceiptRepository>();
        services.AddScoped<IPurchaseReturnRepository, PurchaseReturnRepository>();
        services.AddScoped<IProcurementQuery, ProcurementQuery>();

        services.AddScoped<IExpenseRepository, ExpenseRepository>();
        services.AddScoped<ISupplierPaymentRepository, SupplierPaymentRepository>();
        services.AddScoped<IDayCloseRepository, DayCloseRepository>();
        services.AddScoped<IFinanceQuery, FinanceQuery>();

        services.AddScoped<IPayerRepository, PayerRepository>();
        services.AddScoped<IPolicyRepository, PolicyRepository>();
        services.AddScoped<IClaimRepository, ClaimRepository>();
        services.AddScoped<IInvoiceRepository, InvoiceRepository>();
        services.AddScoped<IPaymentRepository, PaymentRepository>();
        services.AddScoped<ICustomerAccountRepository, CustomerAccountRepository>();
        services.AddScoped<IChronicMedicationRepository, ChronicMedicationRepository>();
        services.AddScoped<IBillingQuery, BillingQuery>();

        services.AddScoped<IDoctorRepository, DoctorRepository>();
        services.AddScoped<IPatientRepository, PatientRepository>();
        services.AddScoped<IPrescriptionRepository, PrescriptionRepository>();
        services.AddScoped<IDispenseRepository, DispenseRepository>();
        services.AddScoped<IDispenseLineQuery, DispenseLineQuery>();
        services.AddScoped<IDispenseReturnRepository, DispenseReturnRepository>();
        services.AddScoped<IControlledRegisterRepository, ControlledRegisterRepository>();
        services.AddScoped<IDispensingQuery, DispensingQuery>();

        services.AddScoped<IStaffLookup, StaffLookup>();
        services.AddScoped<ISupplierLookup, SupplierLookup>();
        services.AddScoped<IBranchLookup, BranchLookup>();

        services.AddScoped<IBranchStatisticsQuery, BranchStatisticsQuery>();
        services.AddScoped<IShiftTotalsQuery, ShiftTotalsQuery>();

        services.AddValidatorsFromAssemblyContaining<LoginRequestValidator>();
        return services;
    }
}
