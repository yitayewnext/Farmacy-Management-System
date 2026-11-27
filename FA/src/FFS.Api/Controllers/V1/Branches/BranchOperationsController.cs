using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Branches;
using FFS.Implementation.Interfaces.Branches;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Branches;

[Authorize]
public sealed class BranchOperationsController(IBranchOperationsService operations) : ApiControllerBase
{
    [HttpGet("transfers")]
    public async Task<ActionResult<ApiResponse<PagedResult<TransferDto>>>> ListTransfers(
        [FromQuery] PageRequest page,
        [FromQuery] string? status,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await operations.ListTransfersAsync(page, status, branchId, cancellationToken));

    [HttpGet("transfers/{id:guid}")]
    public async Task<ActionResult<ApiResponse<TransferDto>>> GetTransfer(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await operations.GetTransferAsync(id, cancellationToken));

    [HttpPost("transfers")]
    public async Task<ActionResult<ApiResponse<TransferDto>>> CreateTransfer(
        [FromBody] CreateTransferRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await operations.CreateTransferAsync(request, cancellationToken), "Transfer raised.");

    [HttpPost("transfers/{id:guid}/approve")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.AuditStockCounts)]
    public async Task<ActionResult<ApiResponse<TransferDto>>> ApproveTransfer(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await operations.ApproveTransferAsync(id, cancellationToken), "Transfer approved.");

    [HttpPost("transfers/{id:guid}/dispatch")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.AuditStockCounts)]
    public async Task<ActionResult<ApiResponse<TransferDto>>> DispatchTransfer(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await operations.DispatchTransferAsync(id, cancellationToken), "Transfer dispatched.");

    [HttpPost("transfers/{id:guid}/receive")]
    public async Task<ActionResult<ApiResponse<TransferDto>>> ReceiveTransfer(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await operations.ReceiveTransferAsync(id, cancellationToken), "Transfer received.");

    [HttpPost("transfers/{id:guid}/decline")]
    public async Task<ActionResult<ApiResponse<TransferDto>>> DeclineTransfer(
        Guid id,
        [FromBody] DeclineTransferRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await operations.DeclineTransferAsync(id, request, cancellationToken), "Transfer declined.");

    [HttpGet("requisitions")]
    public async Task<ActionResult<ApiResponse<PagedResult<RequisitionDto>>>> ListRequisitions(
        [FromQuery] PageRequest page,
        [FromQuery] string? status,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await operations.ListRequisitionsAsync(page, status, branchId, cancellationToken));

    [HttpPost("requisitions")]
    public async Task<ActionResult<ApiResponse<RequisitionDto>>> CreateRequisition(
        [FromBody] CreateRequisitionRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await operations.CreateRequisitionAsync(request, cancellationToken), "Requisition raised.");

    [HttpPost("requisitions/{id:guid}/approve")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.AuditStockCounts)]
    public async Task<ActionResult<ApiResponse<RequisitionDto>>> ApproveRequisition(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await operations.ApproveRequisitionAsync(id, cancellationToken), "Requisition approved.");

    [HttpPost("requisitions/{id:guid}/reject")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.AuditStockCounts)]
    public async Task<ActionResult<ApiResponse<RequisitionDto>>> RejectRequisition(
        Guid id,
        [FromBody] RequisitionDecisionRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await operations.RejectRequisitionAsync(id, request, cancellationToken), "Requisition rejected.");
}
