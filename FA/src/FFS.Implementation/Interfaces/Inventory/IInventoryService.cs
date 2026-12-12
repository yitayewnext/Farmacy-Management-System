using FFS.Implementation.DTOs.Inventory;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Inventory;

public interface IInventoryService
{
    Task<PagedResult<MedicineDto>> ListMedicinesAsync(
        PageRequest page,
        string? search,
        string? category,
        string? schedule,
        string? stockState,
        Guid? branchId,
        bool includeArchived,
        CancellationToken cancellationToken);

    Task<MedicineDetailDto> GetMedicineAsync(Guid id, Guid? branchId, CancellationToken cancellationToken);

    /// <summary>Finds a medicine by a scanned barcode, a 2D pack code or a typed SKU.</summary>
    Task<MedicineDetailDto> GetMedicineByCodeAsync(string code, Guid? branchId, CancellationToken cancellationToken);

    Task<MedicineDto> CreateMedicineAsync(
        CreateMedicineRequest request,
        CancellationToken cancellationToken);

    Task<MedicineDto> UpdateMedicineAsync(
        Guid id,
        MedicineRequest request,
        CancellationToken cancellationToken);

    Task ArchiveMedicineAsync(Guid id, Guid? branchId, CancellationToken cancellationToken);

    Task<MedicineDto> RestoreMedicineAsync(Guid id, CancellationToken cancellationToken);

    Task<PagedResult<BatchDto>> ListBatchesAsync(
        PageRequest page,
        Guid? medicineId,
        Guid? branchId,
        bool expiringOnly,
        CancellationToken cancellationToken);

    Task<BatchDto> CreateBatchAsync(CreateBatchRequest request, CancellationToken cancellationToken);
    Task<BatchDto> SetBatchQuarantineAsync(Guid id, bool quarantined, CancellationToken cancellationToken);

    Task<BatchDto> GetBatchAsync(Guid id, CancellationToken cancellationToken);

    Task<BatchDto> UpdateBatchAsync(Guid id, UpdateBatchRequest request, CancellationToken cancellationToken);

    Task<PagedResult<StockAdjustmentDto>> ListAdjustmentsAsync(
        PageRequest page,
        Guid? medicineId,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<StockAdjustmentDto> CreateAdjustmentAsync(
        CreateAdjustmentRequest request,
        CancellationToken cancellationToken);

    Task<InventoryKpiDto> GetKpisAsync(Guid? branchId, CancellationToken cancellationToken);

    Task<IReadOnlyList<ReorderSuggestionDto>> ReorderSuggestionsAsync(
        Guid? branchId,
        CancellationToken cancellationToken);
}
