using FFS.Implementation.DTOs.Platform;

namespace FFS.Implementation.Interfaces.Platform;

public interface IImportService
{
    Task<ImportResultDto> MedicinesAsync(MedicineImportRequest request, CancellationToken cancellationToken);

    Task<ImportResultDto> BatchesAsync(BatchImportRequest request, CancellationToken cancellationToken);

    Task<ImportResultDto> PatientsAsync(PatientImportRequest request, CancellationToken cancellationToken);
}
