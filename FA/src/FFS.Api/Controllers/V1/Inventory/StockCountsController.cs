using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Inventory;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Inventory;

[Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.AuditStockCounts)]
[Route("api/v1/inventory/stock-counts")]
public sealed class StockCountsController(IStockCountService counts) : ApiControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ApiResponse<PagedResult<StockCountDto>>>> List(
        [FromQuery] PageRequest page, [FromQuery] Guid? branchId, CancellationToken cancellationToken) =>
        Envelope(await counts.ListAsync(page, branchId, cancellationToken));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ApiResponse<StockCountDto>>> Get(Guid id, CancellationToken cancellationToken) =>
        Envelope(await counts.GetAsync(id, cancellationToken));

    [HttpPut("{id:guid}/lines")]
    public async Task<ActionResult<ApiResponse<StockCountDto>>> SaveLines(
        Guid id, [FromBody] SaveStockCountLinesRequest request, CancellationToken cancellationToken) =>
        Envelope(await counts.SaveLinesAsync(id, request, cancellationToken));

    [HttpPost]
    public async Task<ActionResult<ApiResponse<StockCountDto>>> Start(
        [FromBody] StartStockCountRequest request, CancellationToken cancellationToken) =>
        Envelope(await counts.StartAsync(request, cancellationToken));

    [HttpPost("{id:guid}/submit")]
    public async Task<ActionResult<ApiResponse<StockCountDto>>> Submit(
        Guid id, [FromBody] SubmitStockCountRequest request, CancellationToken cancellationToken) =>
        Envelope(await counts.SubmitAsync(id, request, cancellationToken));

    [HttpPost("{id:guid}/approve")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ApproveStockAdjustments)]
    public async Task<ActionResult<ApiResponse<StockCountDto>>> Approve(Guid id, CancellationToken cancellationToken) =>
        Envelope(await counts.ApproveAsync(id, cancellationToken));

    [HttpPost("{id:guid}/cancel")]
    public async Task<ActionResult<ApiResponse<StockCountDto>>> Cancel(Guid id, CancellationToken cancellationToken) =>
        Envelope(await counts.CancelAsync(id, cancellationToken));
}
