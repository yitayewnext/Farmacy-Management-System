using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Platform;
using FFS.Implementation.Interfaces.Platform;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Platform;

/// <summary>Bulk entry. Each import needs the same permission as adding one such record by hand.</summary>
[Authorize]
public sealed class ImportController(IImportService import) : ApiControllerBase
{
    [HttpPost("medicines")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.AddDrugItems)]
    public async Task<ActionResult<ApiResponse<ImportResultDto>>> Medicines(
        [FromBody] MedicineImportRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await import.MedicinesAsync(request, cancellationToken), "Medicines imported.");

    [HttpPost("batches")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ReceiveGrn)]
    public async Task<ActionResult<ApiResponse<ImportResultDto>>> Batches(
        [FromBody] BatchImportRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await import.BatchesAsync(request, cancellationToken), "Stock imported.");

    [HttpPost("patients")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.VerifyPrescriptions)]
    public async Task<ActionResult<ApiResponse<ImportResultDto>>> Patients(
        [FromBody] PatientImportRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await import.PatientsAsync(request, cancellationToken), "Patients imported.");
}
