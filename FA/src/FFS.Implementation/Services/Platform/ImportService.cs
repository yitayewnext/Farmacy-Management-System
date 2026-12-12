using FFS.Implementation.DTOs.Dispensing;
using FFS.Implementation.DTOs.Inventory;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Dispensing;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using FFS.Shared.Exceptions;

namespace FFS.Implementation.Services.Platform;

/// <summary>
/// Adds many records through the same services as the single-record forms, so the same rules apply. Either
/// every row is saved or none is, and every row that fails is reported under <c>rows[index]</c>.
/// </summary>
public sealed class ImportService(
    IInventoryService inventory,
    IDispensingService dispensing,
    IMedicineRepository medicines,
    IPatientRepository patients,
    IUnitOfWork unitOfWork) : IImportService
{
    public Task<ImportResultDto> MedicinesAsync(MedicineImportRequest request, CancellationToken cancellationToken) =>
        ImportAsync(request.Rows, row => inventory.CreateMedicineAsync(new CreateMedicineRequest
        {
            Generic = row.Generic, Brand = row.Brand, Form = row.Form, Strength = row.Strength,
            Category = row.Category, Schedule = row.Schedule, ControlledSchedule = row.ControlledSchedule,
            Sku = row.Sku, Barcode = row.Barcode, ReorderMin = row.ReorderMin, ReorderMax = row.ReorderMax,
            UnitsPerPack = row.UnitsPerPack, PacksPerBox = row.PacksPerBox, UnitPrice = row.UnitPrice,
            CostPrice = row.CostPrice, PreferredSupplierId = row.PreferredSupplierId,
            LeadTimeDays = row.LeadTimeDays, Shelf = row.Shelf, Storage = row.Storage
        }, cancellationToken), cancellationToken);

    public Task<ImportResultDto> BatchesAsync(BatchImportRequest request, CancellationToken cancellationToken) =>
        ImportAsync(request.Rows, async row =>
        {
            var medicine = await medicines.FindBySkuAsync(row.Sku.Trim(), cancellationToken)
                ?? throw new ValidationAppException("sku", "Import the medicine with this SKU first.");

            await inventory.CreateBatchAsync(new CreateBatchRequest
            {
                MedicineId = medicine.Id, BranchId = request.BranchId, BatchNo = row.BatchNo.Trim(), Expiry = row.Expiry,
                Quantity = row.Quantity, UnitCost = row.UnitCost, Location = row.Location, Note = "Opening stock import"
            }, cancellationToken);
        }, cancellationToken);

    public Task<ImportResultDto> PatientsAsync(PatientImportRequest request, CancellationToken cancellationToken) =>
        ImportAsync(request.Rows, async row =>
        {
            // Patients have no key of their own, and sending the same file twice must not double the directory.
            if (await patients.ExistsAsync(row.Name.Trim(), row.Phone.Trim(), row.Age, cancellationToken))
            {
                throw new ConflictAppException("A patient with this name, phone and age is already registered.");
            }

            await dispensing.CreatePatientAsync(row, cancellationToken);
        }, cancellationToken);

    private async Task<ImportResultDto> ImportAsync<T>(
        IReadOnlyList<T> rows,
        Func<T, Task> save,
        CancellationToken cancellationToken)
    {
        var errors = new List<ApiError>();
        await using var transaction = await unitOfWork.BeginTransactionAsync(cancellationToken);

        for (var index = 0; index < rows.Count; index++)
        {
            try
            {
                await save(rows[index]);
            }
            catch (AppException exception) when (exception is not ForbiddenAppException)
            {
                var row = $"rows[{index}]";
                errors.AddRange(exception.Errors is { Count: > 0 } details
                    ? details.Select(x => x with { Field = $"{row}.{x.Field}" })
                    : [new ApiError(row, exception.Message, exception.Code)]);
            }
        }

        if (errors.Count > 0)
        {
            // Leaving without a commit undoes the rows that were accepted.
            throw new ValidationAppException(errors, "Nothing was imported. Correct the rows that were refused.");
        }

        await transaction.CommitAsync(cancellationToken);
        return new ImportResultDto { Imported = rows.Count };
    }
}
