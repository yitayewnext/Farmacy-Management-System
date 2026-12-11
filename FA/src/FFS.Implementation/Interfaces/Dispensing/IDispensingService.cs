using FFS.Implementation.DTOs.Dispensing;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Dispensing;

public interface IDispensingService
{
    Task<PagedResult<DoctorDto>> ListDoctorsAsync(
        PageRequest page,
        string? search,
        CancellationToken cancellationToken);

    Task<DoctorDto> CreateDoctorAsync(DoctorRequest request, CancellationToken cancellationToken);

    Task<DoctorDto> UpdateDoctorAsync(
        Guid id,
        DoctorRequest request,
        CancellationToken cancellationToken);

    Task<PagedResult<PatientDto>> ListPatientsAsync(
        PageRequest page,
        string? search,
        CancellationToken cancellationToken);

    Task<PatientDto> GetPatientAsync(Guid id, CancellationToken cancellationToken);

    Task<PatientDto> CreatePatientAsync(PatientRequest request, CancellationToken cancellationToken);

    Task<PatientDto> UpdatePatientAsync(
        Guid id,
        PatientRequest request,
        CancellationToken cancellationToken);

    Task<PagedResult<PrescriptionDto>> ListPrescriptionsAsync(
        PageRequest page,
        string? status,
        Guid? patientId,
        Guid? branchId,
        string? search,
        CancellationToken cancellationToken);

    Task<PrescriptionDto> GetPrescriptionAsync(Guid id, CancellationToken cancellationToken);

    Task<PrescriptionDto> CreatePrescriptionAsync(
        CreatePrescriptionRequest request,
        CancellationToken cancellationToken);

    Task<PrescriptionDto> VerifyPrescriptionAsync(Guid id, CancellationToken cancellationToken);

    Task<PrescriptionDto> CancelPrescriptionAsync(Guid id, CancellationToken cancellationToken);

    Task<PrescriptionDto> UpdatePrescriptionAsync(Guid id, CreatePrescriptionRequest request, CancellationToken cancellationToken);

    Task<DoctorDto> ArchiveDoctorAsync(Guid id, CancellationToken cancellationToken);

    Task<PatientDto> ArchivePatientAsync(Guid id, CancellationToken cancellationToken);

    Task<IReadOnlyList<InteractionWarningDto>> InteractionsAsync(
        Guid prescriptionId,
        CancellationToken cancellationToken);

    Task<PagedResult<DispenseDto>> ListDispensesAsync(
        PageRequest page,
        Guid? branchId,
        Guid? patientId,
        CancellationToken cancellationToken);

    Task<DispenseDto> GetDispenseAsync(Guid id, CancellationToken cancellationToken);

    Task<DispenseDto> CreateDispenseAsync(
        CreateDispenseRequest request,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<ReturnableItemDto>> ReturnablesAsync(
        Guid patientId,
        CancellationToken cancellationToken);

    Task<PagedResult<DispenseReturnDto>> ListReturnsAsync(
        PageRequest page,
        Guid? patientId,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<DispenseReturnDto> CreateReturnAsync(
        CreateDispenseReturnRequest request,
        CancellationToken cancellationToken);

    Task<PagedResult<ControlledEntryDto>> ListControlledEntriesAsync(
        PageRequest page,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<DispensingKpiDto> GetKpisAsync(Guid? branchId, CancellationToken cancellationToken);
}
