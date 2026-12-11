using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Procurement;
using FFS.Implementation.Interfaces.Procurement;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Procurement;

[Authorize]
public sealed class ProcurementController(IProcurementService procurement) : ApiControllerBase
{
    [HttpGet("suppliers")]
    public async Task<ActionResult<ApiResponse<PagedResult<SupplierDto>>>> ListSuppliers(
        [FromQuery] PageRequest page,
        [FromQuery] string? search,
        [FromQuery] string? status,
        [FromQuery] bool archived,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.ListSuppliersAsync(page, search, status, archived, cancellationToken));

    [HttpGet("suppliers/{id:guid}")]
    public async Task<ActionResult<ApiResponse<SupplierDto>>> GetSupplier(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.GetSupplierAsync(id, cancellationToken));

    [HttpPost("suppliers")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RaiseSupplierOrders)]
    public async Task<ActionResult<ApiResponse<SupplierDto>>> CreateSupplier(
        [FromBody] SupplierRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.CreateSupplierAsync(request, cancellationToken), "Supplier created.");

    [HttpPut("suppliers/{id:guid}")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RaiseSupplierOrders)]
    public async Task<ActionResult<ApiResponse<SupplierDto>>> UpdateSupplier(
        Guid id,
        [FromBody] SupplierRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.UpdateSupplierAsync(id, request, cancellationToken), "Supplier updated.");

    [HttpPost("suppliers/{id:guid}/status")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RaiseSupplierOrders)]
    public async Task<ActionResult<ApiResponse<SupplierDto>>> SetSupplierStatus(
        Guid id,
        [FromBody] SetSupplierStatusRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.SetSupplierStatusAsync(id, request, cancellationToken), "Supplier status updated.");

    [HttpPost("suppliers/{id:guid}/archive")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RaiseSupplierOrders)]
    public async Task<ActionResult<ApiResponse<SupplierDto>>> ArchiveSupplier(Guid id, CancellationToken cancellationToken) =>
        Envelope(await procurement.ArchiveSupplierAsync(id, cancellationToken), "Supplier archived.");

    [HttpPost("suppliers/{id:guid}/restore")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RaiseSupplierOrders)]
    public async Task<ActionResult<ApiResponse<SupplierDto>>> RestoreSupplier(Guid id, CancellationToken cancellationToken) =>
        Envelope(await procurement.RestoreSupplierAsync(id, cancellationToken), "Supplier restored.");

    [HttpGet("orders")]
    public async Task<ActionResult<ApiResponse<PagedResult<PurchaseOrderDto>>>> ListOrders(
        [FromQuery] PageRequest page,
        [FromQuery] string? status,
        [FromQuery] Guid? supplierId,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.ListPurchaseOrdersAsync(page, status, supplierId, branchId, cancellationToken));

    [HttpGet("orders/{id:guid}")]
    public async Task<ActionResult<ApiResponse<PurchaseOrderDto>>> GetOrder(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.GetPurchaseOrderAsync(id, cancellationToken));

    [HttpPost("orders")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RaiseSupplierOrders)]
    public async Task<ActionResult<ApiResponse<PurchaseOrderDto>>> CreateOrder(
        [FromBody] CreatePurchaseOrderRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.CreatePurchaseOrderAsync(request, cancellationToken), "Purchase order created.");

    [HttpPut("orders/{id:guid}")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RaiseSupplierOrders)]
    public async Task<ActionResult<ApiResponse<PurchaseOrderDto>>> UpdateOrder(
        Guid id,
        [FromBody] CreatePurchaseOrderRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.UpdatePurchaseOrderAsync(id, request, cancellationToken), "Purchase order updated.");

    [HttpPost("orders/{id:guid}/send")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RaiseSupplierOrders)]
    public async Task<ActionResult<ApiResponse<PurchaseOrderDto>>> SendOrder(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.SendPurchaseOrderAsync(id, cancellationToken), "Purchase order sent.");

    [HttpPost("orders/{id:guid}/cancel")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RaiseSupplierOrders)]
    public async Task<ActionResult<ApiResponse<PurchaseOrderDto>>> CancelOrder(
        Guid id,
        [FromBody] CancelPurchaseOrderRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.CancelPurchaseOrderAsync(id, request, cancellationToken), "Purchase order cancelled.");

    [HttpGet("receipts")]
    public async Task<ActionResult<ApiResponse<PagedResult<GoodsReceiptDto>>>> ListReceipts(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? supplierId,
        [FromQuery] Guid? purchaseOrderId,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.ListGoodsReceiptsAsync(page, supplierId, purchaseOrderId, cancellationToken));

    [HttpGet("receipts/{id:guid}")]
    public async Task<ActionResult<ApiResponse<GoodsReceiptDto>>> GetReceipt(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.GetGoodsReceiptAsync(id, cancellationToken));

    [HttpPost("receipts")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ReceiveGrn)]
    public async Task<ActionResult<ApiResponse<GoodsReceiptDto>>> CreateReceipt(
        [FromBody] CreateGoodsReceiptRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.CreateGoodsReceiptAsync(request, cancellationToken), "Goods received.");

    [HttpGet("returns")]
    public async Task<ActionResult<ApiResponse<PagedResult<PurchaseReturnDto>>>> ListReturns(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? supplierId,
        [FromQuery] string? status,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.ListPurchaseReturnsAsync(page, supplierId, status, cancellationToken));

    [HttpPost("returns")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ReceiveGrn)]
    public async Task<ActionResult<ApiResponse<PurchaseReturnDto>>> CreateReturn(
        [FromBody] CreatePurchaseReturnRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.CreatePurchaseReturnAsync(request, cancellationToken), "Purchase return raised.");

    [HttpPost("returns/{id:guid}/credit")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ReceiveGrn)]
    public async Task<ActionResult<ApiResponse<PurchaseReturnDto>>> CreditReturn(
        Guid id,
        [FromBody] CreditPurchaseReturnRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.CreditPurchaseReturnAsync(id, request, cancellationToken), "Return credited.");

    [HttpPost("returns/{id:guid}/cancel")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ReceiveGrn)]
    public async Task<ActionResult<ApiResponse<PurchaseReturnDto>>> CancelReturn(
        Guid id,
        [FromBody] CancelPurchaseReturnRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await procurement.CancelPurchaseReturnAsync(id, request, cancellationToken), "Return cancelled.");

    [HttpGet("kpis")]
    public async Task<ActionResult<ApiResponse<ProcurementKpiDto>>> Kpis(
        CancellationToken cancellationToken) =>
        Envelope(await procurement.GetKpisAsync(cancellationToken));
}
