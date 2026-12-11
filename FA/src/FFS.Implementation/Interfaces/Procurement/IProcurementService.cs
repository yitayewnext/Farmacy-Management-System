using FFS.Implementation.DTOs.Procurement;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Procurement;

public interface IProcurementService
{
    Task<PagedResult<SupplierDto>> ListSuppliersAsync(
        PageRequest page,
        string? search,
        string? status,
        bool archived,
        CancellationToken cancellationToken);

    Task<SupplierDto> GetSupplierAsync(Guid id, CancellationToken cancellationToken);

    Task<SupplierDto> CreateSupplierAsync(SupplierRequest request, CancellationToken cancellationToken);

    Task<SupplierDto> UpdateSupplierAsync(
        Guid id,
        SupplierRequest request,
        CancellationToken cancellationToken);

    Task<SupplierDto> SetSupplierStatusAsync(
        Guid id,
        SetSupplierStatusRequest request,
        CancellationToken cancellationToken);

    Task<SupplierDto> ArchiveSupplierAsync(Guid id, CancellationToken cancellationToken);

    Task<SupplierDto> RestoreSupplierAsync(Guid id, CancellationToken cancellationToken);

    Task<PurchaseOrderDto> UpdatePurchaseOrderAsync(
        Guid id,
        CreatePurchaseOrderRequest request,
        CancellationToken cancellationToken);

    Task<PurchaseReturnDto> CancelPurchaseReturnAsync(
        Guid id,
        CancelPurchaseReturnRequest request,
        CancellationToken cancellationToken);

    Task<PagedResult<PurchaseOrderDto>> ListPurchaseOrdersAsync(
        PageRequest page,
        string? status,
        Guid? supplierId,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<PurchaseOrderDto> GetPurchaseOrderAsync(Guid id, CancellationToken cancellationToken);

    Task<PurchaseOrderDto> CreatePurchaseOrderAsync(
        CreatePurchaseOrderRequest request,
        CancellationToken cancellationToken);

    Task<PurchaseOrderDto> SendPurchaseOrderAsync(Guid id, CancellationToken cancellationToken);

    Task<PurchaseOrderDto> CancelPurchaseOrderAsync(
        Guid id,
        CancelPurchaseOrderRequest request,
        CancellationToken cancellationToken);

    Task<PagedResult<GoodsReceiptDto>> ListGoodsReceiptsAsync(
        PageRequest page,
        Guid? supplierId,
        Guid? purchaseOrderId,
        CancellationToken cancellationToken);

    Task<GoodsReceiptDto> GetGoodsReceiptAsync(Guid id, CancellationToken cancellationToken);

    Task<GoodsReceiptDto> CreateGoodsReceiptAsync(
        CreateGoodsReceiptRequest request,
        CancellationToken cancellationToken);

    Task<PagedResult<PurchaseReturnDto>> ListPurchaseReturnsAsync(
        PageRequest page,
        Guid? supplierId,
        string? status,
        CancellationToken cancellationToken);

    Task<PurchaseReturnDto> CreatePurchaseReturnAsync(
        CreatePurchaseReturnRequest request,
        CancellationToken cancellationToken);

    Task<PurchaseReturnDto> CreditPurchaseReturnAsync(
        Guid id,
        CreditPurchaseReturnRequest request,
        CancellationToken cancellationToken);

    Task<ProcurementKpiDto> GetKpisAsync(CancellationToken cancellationToken);
}
