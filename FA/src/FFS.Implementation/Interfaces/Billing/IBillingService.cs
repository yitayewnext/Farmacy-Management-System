using FFS.Implementation.DTOs.Billing;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Billing;

public interface IBillingService
{
    Task<PagedResult<PayerDto>> ListPayersAsync(
        PageRequest page,
        string? search,
        CancellationToken cancellationToken);

    Task<PayerDto> CreatePayerAsync(PayerRequest request, CancellationToken cancellationToken);

    Task<PayerDto> UpdatePayerAsync(Guid id, PayerRequest request, CancellationToken cancellationToken);

    Task<PayerDto> ArchivePayerAsync(Guid id, CancellationToken cancellationToken);

    Task<CustomerAccountDto> ArchiveAccountAsync(Guid id, CancellationToken cancellationToken);

    Task<PagedResult<PolicyDto>> ListPoliciesAsync(
        PageRequest page,
        Guid? customerId,
        Guid? payerId,
        string? status,
        string? search,
        CancellationToken cancellationToken);

    Task<PolicyDto> CreatePolicyAsync(PolicyRequest request, CancellationToken cancellationToken);

    Task<PolicyDto> VerifyPolicyAsync(Guid id, CancellationToken cancellationToken);

    Task<PagedResult<ClaimDto>> ListClaimsAsync(
        PageRequest page,
        string? status,
        Guid? payerId,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<ClaimDto> SubmitClaimAsync(Guid id, CancellationToken cancellationToken);

    Task<ClaimDto> StartClaimReviewAsync(Guid id, CancellationToken cancellationToken);

    Task<ClaimDto> ApproveClaimAsync(Guid id, ApproveClaimRequest request, CancellationToken cancellationToken);

    Task<ClaimDto> RejectClaimAsync(Guid id, CancellationToken cancellationToken);

    Task<ClaimDto> SettleClaimAsync(Guid id, CancellationToken cancellationToken);

    Task<PagedResult<InvoiceDto>> ListInvoicesAsync(
        PageRequest page,
        Guid? branchId,
        string? status,
        Guid? customerId,
        string? search,
        CancellationToken cancellationToken);

    Task<InvoiceDto> GetInvoiceAsync(Guid id, CancellationToken cancellationToken);

    Task<InvoiceDto> CreateInvoiceAsync(CreateInvoiceRequest request, CancellationToken cancellationToken);

    Task<InvoiceDto> VoidInvoiceAsync(Guid id, VoidInvoiceRequest request, CancellationToken cancellationToken);

    Task<PagedResult<PaymentDto>> ListPaymentsAsync(
        PageRequest page,
        Guid? branchId,
        Guid? invoiceId,
        Guid? accountId,
        CancellationToken cancellationToken);

    Task<PaymentDto> RecordInvoicePaymentAsync(
        Guid invoiceId,
        RecordPaymentRequest request,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<InvoiceReturnDto>> ListInvoiceReturnsAsync(
        Guid invoiceId,
        CancellationToken cancellationToken);

    Task<InvoiceReturnDto> CreateInvoiceReturnAsync(
        Guid invoiceId,
        CreateInvoiceReturnRequest request,
        CancellationToken cancellationToken);

    Task<PaymentDto> RefundPaymentAsync(
        Guid paymentId,
        RefundPaymentRequest request,
        CancellationToken cancellationToken);

    Task<PaymentDto> RecordAccountPaymentAsync(
        Guid accountId,
        RecordPaymentRequest request,
        CancellationToken cancellationToken);

    Task<PagedResult<CustomerAccountDto>> ListAccountsAsync(
        PageRequest page,
        string? search,
        CancellationToken cancellationToken);

    Task<CustomerAccountDto> GetAccountAsync(Guid id, CancellationToken cancellationToken);

    Task<CustomerAccountDto> CreateAccountAsync(
        CustomerAccountRequest request,
        CancellationToken cancellationToken);

    Task<CustomerAccountDto> UpdateAccountAsync(
        Guid id,
        CustomerAccountRequest request,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<ChronicMedicationDto>> ListChronicAsync(
        Guid accountId,
        CancellationToken cancellationToken);

    Task<ChronicMedicationDto> CreateChronicAsync(
        Guid accountId,
        ChronicMedicationRequest request,
        CancellationToken cancellationToken);

    Task<ChronicMedicationDto> MarkRefilledAsync(Guid id, CancellationToken cancellationToken);

    Task<BillingKpiDto> GetKpisAsync(Guid? branchId, CancellationToken cancellationToken);
}
