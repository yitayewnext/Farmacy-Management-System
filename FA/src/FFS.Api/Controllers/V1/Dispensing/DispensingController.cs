using FFS.Api.Authorization;
using FFS.Implementation.DTOs.Dispensing;
using FFS.Implementation.Interfaces.Dispensing;
using FFS.Shared.Api;
using FFS.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FFS.Api.Controllers.V1.Dispensing;

[Authorize]
public sealed class DispensingController(IDispensingService dispensing) : ApiControllerBase
{
    [HttpGet("doctors")]
    public async Task<ActionResult<ApiResponse<PagedResult<DoctorDto>>>> ListDoctors(
        [FromQuery] PageRequest page,
        [FromQuery] string? search,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.ListDoctorsAsync(page, search, cancellationToken));

    [HttpPost("doctors")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.VerifyPrescriptions)]
    public async Task<ActionResult<ApiResponse<DoctorDto>>> CreateDoctor(
        [FromBody] DoctorRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.CreateDoctorAsync(request, cancellationToken), "Doctor saved.");

    [HttpPut("doctors/{id:guid}")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.VerifyPrescriptions)]
    public async Task<ActionResult<ApiResponse<DoctorDto>>> UpdateDoctor(
        Guid id,
        [FromBody] DoctorRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.UpdateDoctorAsync(id, request, cancellationToken), "Doctor updated.");

    [HttpPost("doctors/{id:guid}/archive")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.VerifyPrescriptions)]
    public async Task<ActionResult<ApiResponse<DoctorDto>>> ArchiveDoctor(Guid id, CancellationToken cancellationToken) =>
        Envelope(await dispensing.ArchiveDoctorAsync(id, cancellationToken), "Doctor archived.");

    [HttpGet("patients")]
    public async Task<ActionResult<ApiResponse<PagedResult<PatientDto>>>> ListPatients(
        [FromQuery] PageRequest page,
        [FromQuery] string? search,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.ListPatientsAsync(page, search, cancellationToken));

    [HttpGet("patients/{id:guid}")]
    public async Task<ActionResult<ApiResponse<PatientDto>>> GetPatient(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.GetPatientAsync(id, cancellationToken));

    [HttpPost("patients")]
    public async Task<ActionResult<ApiResponse<PatientDto>>> CreatePatient(
        [FromBody] PatientRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.CreatePatientAsync(request, cancellationToken), "Patient saved.");

    [HttpPut("patients/{id:guid}")]
    public async Task<ActionResult<ApiResponse<PatientDto>>> UpdatePatient(
        Guid id,
        [FromBody] PatientRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.UpdatePatientAsync(id, request, cancellationToken), "Patient updated.");

    [HttpPost("patients/{id:guid}/archive")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.VerifyPrescriptions)]
    public async Task<ActionResult<ApiResponse<PatientDto>>> ArchivePatient(Guid id, CancellationToken cancellationToken) =>
        Envelope(await dispensing.ArchivePatientAsync(id, cancellationToken), "Patient archived.");

    [HttpGet("prescriptions")]
    public async Task<ActionResult<ApiResponse<PagedResult<PrescriptionDto>>>> ListPrescriptions(
        [FromQuery] PageRequest page,
        [FromQuery] string? status,
        [FromQuery] Guid? patientId,
        [FromQuery] Guid? branchId,
        [FromQuery] string? search,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.ListPrescriptionsAsync(
            page, status, patientId, branchId, search, cancellationToken));

    [HttpGet("prescriptions/{id:guid}")]
    public async Task<ActionResult<ApiResponse<PrescriptionDto>>> GetPrescription(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.GetPrescriptionAsync(id, cancellationToken));

    [HttpPost("prescriptions")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.VerifyPrescriptions)]
    public async Task<ActionResult<ApiResponse<PrescriptionDto>>> CreatePrescription(
        [FromBody] CreatePrescriptionRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.CreatePrescriptionAsync(request, cancellationToken), "Prescription recorded.");

    [HttpPost("prescriptions/{id:guid}/verify")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.VerifyPrescriptions)]
    public async Task<ActionResult<ApiResponse<PrescriptionDto>>> VerifyPrescription(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.VerifyPrescriptionAsync(id, cancellationToken), "Prescription verified.");

    [HttpPut("prescriptions/{id:guid}")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.VerifyPrescriptions)]
    public async Task<ActionResult<ApiResponse<PrescriptionDto>>> UpdatePrescription(
        Guid id,
        [FromBody] CreatePrescriptionRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.UpdatePrescriptionAsync(id, request, cancellationToken), "Prescription updated.");

    [HttpPost("prescriptions/{id:guid}/cancel")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.VerifyPrescriptions)]
    public async Task<ActionResult<ApiResponse<PrescriptionDto>>> CancelPrescription(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.CancelPrescriptionAsync(id, cancellationToken), "Prescription cancelled.");

    [HttpGet("prescriptions/{id:guid}/interactions")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<InteractionWarningDto>>>> Interactions(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.InteractionsAsync(id, cancellationToken));

    [HttpGet("dispenses")]
    public async Task<ActionResult<ApiResponse<PagedResult<DispenseDto>>>> ListDispenses(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? branchId,
        [FromQuery] Guid? patientId,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.ListDispensesAsync(page, branchId, patientId, cancellationToken));

    [HttpGet("dispenses/{id:guid}")]
    public async Task<ActionResult<ApiResponse<DispenseDto>>> GetDispense(
        Guid id,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.GetDispenseAsync(id, cancellationToken));

    [HttpPost("dispenses")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.ProcessPosSales)]
    public async Task<ActionResult<ApiResponse<DispenseDto>>> CreateDispense(
        [FromBody] CreateDispenseRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.CreateDispenseAsync(request, cancellationToken), "Dispensed.");

    [HttpGet("patients/{patientId:guid}/returnables")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ReturnableItemDto>>>> Returnables(
        Guid patientId,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.ReturnablesAsync(patientId, cancellationToken));

    [HttpGet("returns")]
    public async Task<ActionResult<ApiResponse<PagedResult<DispenseReturnDto>>>> ListReturns(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? patientId,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.ListReturnsAsync(page, patientId, branchId, cancellationToken));

    [HttpPost("returns")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.RecordRefunds)]
    public async Task<ActionResult<ApiResponse<DispenseReturnDto>>> CreateReturn(
        [FromBody] CreateDispenseReturnRequest request,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.CreateReturnAsync(request, cancellationToken), "Return recorded.");

    [HttpGet("controlled-entries")]
    [Authorize(Policy = ApiPolicies.PermissionPrefix + SystemPermissions.OverseeControlledDrugs)]
    public async Task<ActionResult<ApiResponse<PagedResult<ControlledEntryDto>>>> ListControlledEntries(
        [FromQuery] PageRequest page,
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.ListControlledEntriesAsync(page, branchId, cancellationToken));

    [HttpGet("kpis")]
    public async Task<ActionResult<ApiResponse<DispensingKpiDto>>> Kpis(
        [FromQuery] Guid? branchId,
        CancellationToken cancellationToken) =>
        Envelope(await dispensing.GetKpisAsync(branchId, cancellationToken));
}
