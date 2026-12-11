using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Billing;
using FFS.Implementation.Interfaces.Billing;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Billing;

[Authorize]
public sealed class BillingController(IBillingService billing) : ApiControllerBase
{
    [HttpGet("payers")]
    public async Task<ActionResult<ApiResponse<PagedResult<PayerDto>>>> ListPayers(
        [FromQuery] PageRequest page,
        [FromQuery] string? search,
        CancellationToken cancellationToken) =>
        Envelope(await billing.ListPayersAsync(page, search, cancellationToken));

    [HttpPost("payers")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<PayerDto>>> CreatePayer(
        [FromBody] PayerRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.CreatePayerAsync(request, cancellationToken), "Payer created.");

    [HttpPut("payers/{id:guid}")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<PayerDto>>> UpdatePayer(
        Guid id,
        [FromBody] PayerRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.UpdatePayerAsync(id, request, cancellationToken), "Payer updated.");

    [HttpPost("payers/{id:guid}/archive")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<PayerDto>>> ArchivePayer(Guid id, CancellationToken cancellationToken) =>
        Envelope(await billing.ArchivePayerAsync(id, cancellationToken), "Payer archived.");

    [HttpGet("policies")]
    public async Task<ActionResult<ApiResponse<PagedResult<PolicyDto>>>> ListPolicies(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? customerId,
        [FromQuery] Guid? payerId,
        [FromQuery] string? status,
        [FromQuery] string? search,
        CancellationToken cancellationToken) =>
        Envelope(await billing.ListPoliciesAsync(page, customerId, payerId, status, search, cancellationToken));

    [HttpPost("policies")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<PolicyDto>>> CreatePolicy(
        [FromBody] PolicyRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.CreatePolicyAsync(request, cancellationToken), "Policy recorded.");

    [HttpPost("policies/{id:guid}/verify")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
    public async Task<ActionResult<ApiResponse<PolicyDto>>> VerifyPolicy(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await billing.VerifyPolicyAsync(id, cancellationToken), "Policy verified.");

    [HttpGet("claims")]
    public async Task<ActionResult<ApiResponse<PagedResult<ClaimDto>>>> ListClaims(
        [FromQuery] PageRequest page,
        [FromQuery] string? status,
        [FromQuery] Guid? payerId,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await billing.ListClaimsAsync(page, status, payerId, branchId, cancellationToken));

    [HttpPost("claims/{id:guid}/submit")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
    public async Task<ActionResult<ApiResponse<ClaimDto>>> SubmitClaim(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await billing.SubmitClaimAsync(id, cancellationToken), "Claim submitted.");

    [HttpPost("claims/{id:guid}/review")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
    public async Task<ActionResult<ApiResponse<ClaimDto>>> StartReview(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await billing.StartClaimReviewAsync(id, cancellationToken), "Claim review started.");

    [HttpPost("claims/{id:guid}/approve")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
    public async Task<ActionResult<ApiResponse<ClaimDto>>> ApproveClaim(
        Guid id,
        [FromBody] ApproveClaimRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.ApproveClaimAsync(id, request, cancellationToken), "Claim approved.");

    [HttpPost("claims/{id:guid}/reject")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
    public async Task<ActionResult<ApiResponse<ClaimDto>>> RejectClaim(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await billing.RejectClaimAsync(id, cancellationToken), "Claim rejected.");

    [HttpPost("claims/{id:guid}/settle")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ViewFinancialReports)]
    public async Task<ActionResult<ApiResponse<ClaimDto>>> SettleClaim(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await billing.SettleClaimAsync(id, cancellationToken), "Claim settled.");

    [HttpGet("invoices")]
    public async Task<ActionResult<ApiResponse<PagedResult<InvoiceDto>>>> ListInvoices(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? branchId,
        [FromQuery] string? status,
        [FromQuery] Guid? customerId,
        [FromQuery] string? search,
        CancellationToken cancellationToken) =>
        Envelope(await billing.ListInvoicesAsync(page, branchId, status, customerId, search, cancellationToken));

    [HttpGet("invoices/{id:guid}")]
    public async Task<ActionResult<ApiResponse<InvoiceDto>>> GetInvoice(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await billing.GetInvoiceAsync(id, cancellationToken));

    [HttpPost("invoices")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<InvoiceDto>>> CreateInvoice(
        [FromBody] CreateInvoiceRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.CreateInvoiceAsync(request, cancellationToken), "Sale completed.");

    [HttpPost("invoices/{id:guid}/void")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RecordRefunds)]
    public async Task<ActionResult<ApiResponse<InvoiceDto>>> VoidInvoice(
        Guid id,
        [FromBody] VoidInvoiceRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.VoidInvoiceAsync(id, request, cancellationToken), "Invoice voided.");

    [HttpGet("payments")]
    public async Task<ActionResult<ApiResponse<PagedResult<PaymentDto>>>> ListPayments(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? branchId,
        [FromQuery] Guid? invoiceId,
        [FromQuery] Guid? accountId,
        CancellationToken cancellationToken) =>
        Envelope(await billing.ListPaymentsAsync(page, branchId, invoiceId, accountId, cancellationToken));

    [HttpPost("invoices/{invoiceId:guid}/payments")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<PaymentDto>>> RecordInvoicePayment(
        Guid invoiceId,
        [FromBody] RecordPaymentRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.RecordInvoicePaymentAsync(invoiceId, request, cancellationToken), "Payment recorded.");

    [HttpGet("invoices/{id:guid}/returns")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<InvoiceReturnDto>>>> ListInvoiceReturns(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await billing.ListInvoiceReturnsAsync(id, cancellationToken));

    [HttpPost("invoices/{id:guid}/returns")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RecordRefunds)]
    public async Task<ActionResult<ApiResponse<InvoiceReturnDto>>> CreateInvoiceReturn(
        Guid id,
        [FromBody] CreateInvoiceReturnRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.CreateInvoiceReturnAsync(id, request, cancellationToken), "Return recorded.");

    [HttpPost("payments/{id:guid}/refund")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RecordRefunds)]
    public async Task<ActionResult<ApiResponse<PaymentDto>>> RefundPayment(
        Guid id,
        [FromBody] RefundPaymentRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.RefundPaymentAsync(id, request, cancellationToken), "Payment refunded.");

    [HttpPost("accounts/{accountId:guid}/payments")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<PaymentDto>>> RecordAccountPayment(
        Guid accountId,
        [FromBody] RecordPaymentRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.RecordAccountPaymentAsync(accountId, request, cancellationToken), "Payment recorded.");

    [HttpGet("accounts")]
    public async Task<ActionResult<ApiResponse<PagedResult<CustomerAccountDto>>>> ListAccounts(
        [FromQuery] PageRequest page,
        [FromQuery] string? search,
        CancellationToken cancellationToken) =>
        Envelope(await billing.ListAccountsAsync(page, search, cancellationToken));

    [HttpGet("accounts/{id:guid}")]
    public async Task<ActionResult<ApiResponse<CustomerAccountDto>>> GetAccount(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await billing.GetAccountAsync(id, cancellationToken));

    [HttpPost("accounts")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<CustomerAccountDto>>> CreateAccount(
        [FromBody] CustomerAccountRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.CreateAccountAsync(request, cancellationToken), "Account opened.");

    [HttpPut("accounts/{id:guid}")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<CustomerAccountDto>>> UpdateAccount(
        Guid id,
        [FromBody] CustomerAccountRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.UpdateAccountAsync(id, request, cancellationToken), "Account updated.");

    [HttpPost("accounts/{id:guid}/archive")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<CustomerAccountDto>>> ArchiveAccount(Guid id, CancellationToken cancellationToken) =>
        Envelope(await billing.ArchiveAccountAsync(id, cancellationToken), "Account archived.");

    [HttpGet("accounts/{accountId:guid}/chronic")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ChronicMedicationDto>>>> ListChronic(
        Guid accountId,
        CancellationToken cancellationToken) =>
        Envelope(await billing.ListChronicAsync(accountId, cancellationToken));

    [HttpPost("accounts/{accountId:guid}/chronic")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<ChronicMedicationDto>>> CreateChronic(
        Guid accountId,
        [FromBody] ChronicMedicationRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await billing.CreateChronicAsync(accountId, request, cancellationToken), "Chronic medication saved.");

    [HttpPost("chronic/{id:guid}/refill")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<ChronicMedicationDto>>> MarkRefilled(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await billing.MarkRefilledAsync(id, cancellationToken), "Refill recorded.");

    [HttpGet("kpis")]
    public async Task<ActionResult<ApiResponse<BillingKpiDto>>> Kpis(
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await billing.GetKpisAsync(branchId, cancellationToken));
}
