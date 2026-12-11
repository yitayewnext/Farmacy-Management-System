using FFS.Infrastructure.Models.Billing;

namespace FFS.Implementation.Interfaces.Billing;

public sealed record InvoiceBalanceRow(
    decimal PatientDue,
    decimal Paid,
    DateOnly DueAt);

public sealed record AccountCreditRow(
    decimal Balance,
    decimal CreditLimit);

public sealed record ClaimReceivableRow(
    decimal Claimed,
    decimal Approved);

public sealed record BillingKpiInputs(
    IReadOnlyList<decimal> WeekInvoiceSubtotals,
    IReadOnlyList<decimal> WeekPaymentAmounts,
    IReadOnlyList<InvoiceBalanceRow> NonAccountInvoices,
    IReadOnlyList<AccountCreditRow> Accounts,
    int OpenClaimCount,
    IReadOnlyList<ClaimReceivableRow> ReceivableClaims,
    int RefillsDue);

public interface IPayerRepository
{
    Task<(IReadOnlyList<Payer> Items, int Total)> ListAsync(
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Payer?> FindAsync(
        Guid id,
        bool includeArchived = false,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<bool> NameExistsAsync(
        string name,
        Guid? excludePayerId = null,
        CancellationToken cancellationToken = default);

    void Add(Payer payer);
}

public interface IPolicyRepository
{
    Task<(IReadOnlyList<Policy> Items, int Total)> ListAsync(
        Guid? customerId,
        Guid? payerId,
        string? status,
        DateOnly today,
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Policy?> FindAsync(
        Guid id,
        bool withDetails = false,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<bool> MemberExistsAsync(
        Guid payerId,
        string memberId,
        CancellationToken cancellationToken = default);

    void Add(Policy policy);
}

public interface IClaimRepository
{
    Task<(IReadOnlyList<Claim> Items, int Total)> ListAsync(
        string? status,
        Guid? payerId,
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Claim?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(Claim claim);

    void RemoveRange(IEnumerable<Claim> claims);
}

public interface IInvoiceRepository
{
    Task<(IReadOnlyList<Invoice> Items, int Total)> ListAsync(
        Guid? branchId,
        Guid? customerId,
        string? status,
        DateOnly today,
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Invoice?> FindAsync(
        Guid id,
        bool withDetails = false,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<Invoice?> FindForVoidAsync(
        Guid id,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Invoice>> ListOpenForAccountAsync(
        Guid accountId,
        CancellationToken cancellationToken = default);

    Task<Invoice?> FindForReturnAsync(
        Guid id,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<InvoiceReturn>> ListReturnsAsync(
        Guid invoiceId,
        CancellationToken cancellationToken = default);

    void Add(Invoice invoice);

    void AddReturn(InvoiceReturn invoiceReturn);
}

public interface IPaymentRepository
{
    Task<(IReadOnlyList<Payment> Items, int Total)> ListAsync(
        Guid? branchId,
        Guid? invoiceId,
        Guid? accountId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Payment?> FindWithDetailsAsync(
        Guid id,
        CancellationToken cancellationToken = default);

    Task<Payment?> FindForRefundAsync(
        Guid id,
        CancellationToken cancellationToken = default);

    void Add(Payment payment);
}

public interface ICustomerAccountRepository
{
    Task<(IReadOnlyList<CustomerAccount> Items, int Total)> ListAsync(
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<CustomerAccount?> FindAsync(
        Guid id,
        bool includeArchived = false,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<bool> ExistsAsync(
        Guid id,
        bool includeArchived = false,
        CancellationToken cancellationToken = default);

    void Add(CustomerAccount account);
}

public interface IChronicMedicationRepository
{
    Task<IReadOnlyList<ChronicMedication>> ListForAccountAsync(
        Guid accountId,
        CancellationToken cancellationToken = default);

    Task<ChronicMedication?> FindAsync(
        Guid id,
        bool withDetails = false,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(ChronicMedication medication);
}

public interface IBillingQuery
{
    Task<BillingKpiInputs> KpiInputsAsync(
        Guid? branchId,
        DateOnly weekStart,
        DateTimeOffset weekStartAt,
        DateOnly refillHorizon,
        CancellationToken cancellationToken = default);
}

