using FFS.Infrastructure.Models.Dispensing;

namespace FFS.Implementation.Interfaces.Dispensing;

public sealed record DispensingKpiInputs(
    int PendingPrescriptions,
    int PartialPrescriptions,
    IReadOnlyList<decimal> DispensedTotalsToday,
    int ControlledToday,
    IReadOnlyList<decimal> RefundTotalsToday);

public interface IDoctorRepository
{
    Task<(IReadOnlyList<Doctor> Items, int Total)> ListAsync(
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Doctor?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(Doctor doctor);
}

public interface IPatientRepository
{
    Task<(IReadOnlyList<Patient> Items, int Total)> ListAsync(
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Patient?> FindAsync(
        Guid id,
        bool includeArchived = false,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    Task<bool> ExistsAsync(string name, string phone, int age, CancellationToken cancellationToken = default);

    void Add(Patient patient);

    void AddAllergy(PatientAllergy allergy);

    void RemoveAllergy(PatientAllergy allergy);

    void AddCondition(PatientCondition condition);

    void RemoveCondition(PatientCondition condition);
}

public interface IPrescriptionRepository
{
    Task<(IReadOnlyList<Prescription> Items, int Total)> ListAsync(
        string? status,
        Guid? patientId,
        Guid? branchId,
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Prescription?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default);

    void Add(Prescription prescription);
}

public interface IDispenseRepository
{
    Task<(IReadOnlyList<Dispense> Items, int Total)> ListAsync(
        Guid? branchId,
        Guid? patientId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<Dispense?> FindAsync(
        Guid id,
        CancellationToken cancellationToken = default);

    void Add(Dispense dispense);
}

public interface IDispenseLineQuery
{
    Task<IReadOnlyList<DispenseLine>> ListForPatientAsync(
        Guid patientId,
        CancellationToken cancellationToken = default);

    Task<int> ReturnedQuantityAsync(
        Guid patientId,
        Guid medicineId,
        Guid batchId,
        CancellationToken cancellationToken = default);
}

public interface IDispenseReturnRepository
{
    Task<(IReadOnlyList<DispenseReturn> Items, int Total)> ListAsync(
        Guid? branchId,
        Guid? patientId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    Task<DispenseReturn?> FindAsync(
        Guid id,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<DispenseReturn>> ListForPatientAsync(
        Guid patientId,
        CancellationToken cancellationToken = default);

    void Add(DispenseReturn dispenseReturn);
}

public interface IControlledRegisterRepository
{
    Task<(IReadOnlyList<ControlledEntry> Items, int Total)> ListAsync(
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default);

    void Add(ControlledEntry entry);
}

public interface IDispensingQuery
{
    Task<DispensingKpiInputs> KpiInputsAsync(
        Guid? branchId,
        DateTimeOffset dayStart,
        CancellationToken cancellationToken = default);
}
