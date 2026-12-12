using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Inventory;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Inventory;

[Authorize]
public sealed class InventoryController(IInventoryService inventory) : ApiControllerBase
{
    [HttpGet("medicines")]
    public async Task<ActionResult<ApiResponse<PagedResult<MedicineDto>>>> ListMedicines(
        [FromQuery] PageRequest page,
        [FromQuery] string? search,
        [FromQuery] string? category,
        [FromQuery] string? schedule,
        [FromQuery] string? stockState,
        [FromQuery] Guid? branchId,
        [FromQuery] bool includeArchived,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.ListMedicinesAsync(
            page, search, category, schedule, stockState, branchId, includeArchived, cancellationToken));

    [HttpGet("medicines/{id:guid}")]
    public async Task<ActionResult<ApiResponse<MedicineDetailDto>>> GetMedicine(
        Guid id,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.GetMedicineAsync(id, branchId, cancellationToken));

    /// <summary>The code is a query value because SKUs and pack codes may contain slashes.</summary>
    [HttpGet("medicines/by-barcode")]
    public async Task<ActionResult<ApiResponse<MedicineDetailDto>>> GetMedicineByCode(
        [FromQuery] string code,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.GetMedicineByCodeAsync(code, branchId, cancellationToken));

    [HttpPost("medicines")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.AddDrugItems)]
    public async Task<ActionResult<ApiResponse<MedicineDto>>> CreateMedicine(
        [FromBody] CreateMedicineRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.CreateMedicineAsync(request, cancellationToken), "Medicine added.");

    [HttpPut("medicines/{id:guid}")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.AddDrugItems)]
    public async Task<ActionResult<ApiResponse<MedicineDto>>> UpdateMedicine(
        Guid id,
        [FromBody] MedicineRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.UpdateMedicineAsync(id, request, cancellationToken), "Medicine updated.");

    [HttpDelete("medicines/{id:guid}")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.AddDrugItems)]
    public async Task<ActionResult<ApiResponse<object?>>> ArchiveMedicine(
        Guid id,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken)
    {
        await inventory.ArchiveMedicineAsync(id, branchId, cancellationToken);
        return Acknowledged("Medicine archived.");
    }

    [HttpPost("medicines/{id:guid}/restore")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.AddDrugItems)]
    public async Task<ActionResult<ApiResponse<MedicineDto>>> RestoreMedicine(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.RestoreMedicineAsync(id, cancellationToken), "Medicine restored.");

    [HttpGet("batches/{id:guid}")]
    public async Task<ActionResult<ApiResponse<BatchDto>>> GetBatch(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.GetBatchAsync(id, cancellationToken));

    [HttpPut("batches/{id:guid}")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ApproveStockAdjustments)]
    public async Task<ActionResult<ApiResponse<BatchDto>>> UpdateBatch(
        Guid id,
        [FromBody] UpdateBatchRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.UpdateBatchAsync(id, request, cancellationToken), "Batch updated.");

    [HttpGet("batches")]
    public async Task<ActionResult<ApiResponse<PagedResult<BatchDto>>>> ListBatches(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? medicineId,
        [FromQuery] Guid? branchId,
        [FromQuery] bool expiringOnly,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.ListBatchesAsync(
            page, medicineId, branchId, expiringOnly, cancellationToken));

    [HttpPost("batches")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ReceiveGrn)]
    public async Task<ActionResult<ApiResponse<BatchDto>>> CreateBatch(
        [FromBody] CreateBatchRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.CreateBatchAsync(request, cancellationToken), "Batch added.");

    [HttpPut("batches/{id:guid}/quarantine")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ApproveStockAdjustments)]
    public async Task<ActionResult<ApiResponse<BatchDto>>> SetBatchQuarantine(
        Guid id,
        [FromBody] SetBatchQuarantineRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.SetBatchQuarantineAsync(id, request.Quarantined, cancellationToken));

    [HttpGet("adjustments")]
    public async Task<ActionResult<ApiResponse<PagedResult<StockAdjustmentDto>>>> ListAdjustments(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? medicineId,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.ListAdjustmentsAsync(page, medicineId, branchId, cancellationToken));

    [HttpPost("adjustments")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ApproveStockAdjustments)]
    public async Task<ActionResult<ApiResponse<StockAdjustmentDto>>> CreateAdjustment(
        [FromBody] CreateAdjustmentRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.CreateAdjustmentAsync(request, cancellationToken), "Stock adjusted.");

    [HttpGet("kpis")]
    public async Task<ActionResult<ApiResponse<InventoryKpiDto>>> Kpis(
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.GetKpisAsync(branchId, cancellationToken));

    [HttpGet("reorder")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ReorderSuggestionDto>>>> Reorder(
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await inventory.ReorderSuggestionsAsync(branchId, cancellationToken));
}
