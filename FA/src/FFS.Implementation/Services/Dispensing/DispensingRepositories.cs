using FFS.Implementation.Interfaces.Dispensing;
using FFS.Infrastructure.Models.Dispensing;
using FFS.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using FFS.Infrastructure.DataContexts;

namespace FFS.Implementation.Services.Dispensing;

public sealed class DoctorRepository(FFSDbContext db) : IDoctorRepository
{
    public async Task<(IReadOnlyList<Doctor> Items, int Total)> ListAsync(
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Doctors.AsNoTracking().Where(x => !x.IsArchived);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.Name.Contains(term) ||
                x.Specialty.Contains(term) ||
                x.Clinic.Contains(term) ||
                x.Licence.Contains(term));
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderBy(x => x.Name)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public async Task<Doctor?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Doctors.Where(x => !x.IsArchived);
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(Doctor doctor) => db.Doctors.Add(doctor);
}

public sealed class PatientRepository(FFSDbContext db) : IPatientRepository
{
    public async Task<(IReadOnlyList<Patient> Items, int Total)> ListAsync(
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.Patients
            .AsNoTracking()
            .Include(x => x.Allergies)
            .Include(x => x.Conditions)
            .Where(x => !x.IsArchived);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.Name.Contains(term) ||
                x.Code.Contains(term) ||
                x.Phone.Contains(term));
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderBy(x => x.Name)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<bool> ExistsAsync(
        string name,
        string phone,
        int age,
        CancellationToken cancellationToken = default)
    {
        var lowered = name.ToLowerInvariant();
        return db.Patients.AnyAsync(
            x => !x.IsArchived && x.Phone == phone && x.Age == age && x.Name.ToLower() == lowered,
            cancellationToken);
    }

    public async Task<Patient?> FindAsync(
        Guid id,
        bool includeArchived = false,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.Patients
            .Include(x => x.Allergies)
            .Include(x => x.Conditions)
            .AsQueryable();

        if (!includeArchived)
        {
            query = query.Where(x => !x.IsArchived);
        }

        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(Patient patient) => db.Patients.Add(patient);

    public void AddAllergy(PatientAllergy allergy) => db.PatientAllergies.Add(allergy);

    public void RemoveAllergy(PatientAllergy allergy) => db.PatientAllergies.Remove(allergy);

    public void AddCondition(PatientCondition condition) => db.PatientConditions.Add(condition);

    public void RemoveCondition(PatientCondition condition) => db.PatientConditions.Remove(condition);
}

public sealed class PrescriptionRepository(FFSDbContext db) : IPrescriptionRepository
{
    public async Task<(IReadOnlyList<Prescription> Items, int Total)> ListAsync(
        string? status,
        Guid? patientId,
        Guid? branchId,
        string? search,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = DetailedQuery();

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(x => x.Status == status);
        }

        if (patientId is { } patient)
        {
            query = query.Where(x => x.PatientId == patient);
        }

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.Number.Contains(term) ||
                x.Patient.Name.Contains(term) ||
                x.Doctor.Name.Contains(term));
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.IssuedAt)
            .ThenByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public async Task<Prescription?> FindAsync(
        Guid id,
        bool tracking = false,
        CancellationToken cancellationToken = default)
    {
        var query = DetailedQuery();
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public void Add(Prescription prescription) => db.Prescriptions.Add(prescription);

    private IQueryable<Prescription> DetailedQuery() =>
        db.Prescriptions
            .Include(x => x.Patient)
            .Include(x => x.Doctor)
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .AsQueryable();
}

public sealed class DispenseRepository(FFSDbContext db) : IDispenseRepository
{
    public async Task<(IReadOnlyList<Dispense> Items, int Total)> ListAsync(
        Guid? branchId,
        Guid? patientId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = DetailedQuery();

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        if (patientId is { } patient)
        {
            query = query.Where(x => x.PatientId == patient);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.DispensedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<Dispense?> FindAsync(Guid id, CancellationToken cancellationToken = default) =>
        DetailedQuery().FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

    public void Add(Dispense dispense) => db.Dispenses.Add(dispense);

    private IQueryable<Dispense> DetailedQuery() =>
        db.Dispenses
            .AsNoTracking()
            .Include(x => x.Invoice)
            .Include(x => x.Patient)
            .Include(x => x.Prescription)
            .Include(x => x.Lines)
            .ThenInclude(x => x.Medicine)
            .AsQueryable();
}

public sealed class DispenseLineQuery(FFSDbContext db) : IDispenseLineQuery
{
    public async Task<IReadOnlyList<DispenseLine>> ListForPatientAsync(
        Guid patientId,
        CancellationToken cancellationToken = default) =>
        await db.DispenseLines
            .AsNoTracking()
            .Include(x => x.Dispense)
            .Include(x => x.Medicine)
            .Where(x => x.Dispense.PatientId == patientId)
            .ToListAsync(cancellationToken);

    public Task<int> ReturnedQuantityAsync(
        Guid patientId,
        Guid medicineId,
        Guid batchId,
        CancellationToken cancellationToken = default) =>
        db.DispenseReturns
            .AsNoTracking()
            .Where(x =>
                x.PatientId == patientId &&
                x.MedicineId == medicineId &&
                x.BatchId == batchId)
            .SumAsync(x => x.Quantity, cancellationToken);
}

public sealed class DispenseReturnRepository(FFSDbContext db) : IDispenseReturnRepository
{
    public async Task<(IReadOnlyList<DispenseReturn> Items, int Total)> ListAsync(
        Guid? branchId,
        Guid? patientId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.DispenseReturns
            .AsNoTracking()
            .Include(x => x.Patient)
            .Include(x => x.Medicine)
            .AsQueryable();

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        if (patientId is { } patient)
        {
            query = query.Where(x => x.PatientId == patient);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.LoggedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<DispenseReturn?> FindAsync(Guid id, CancellationToken cancellationToken = default) =>
        db.DispenseReturns
            .AsNoTracking()
            .Include(x => x.Patient)
            .Include(x => x.Medicine)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

    public async Task<IReadOnlyList<DispenseReturn>> ListForPatientAsync(
        Guid patientId,
        CancellationToken cancellationToken = default) =>
        await db.DispenseReturns
            .AsNoTracking()
            .Where(x => x.PatientId == patientId)
            .ToListAsync(cancellationToken);

    public void Add(DispenseReturn dispenseReturn) => db.DispenseReturns.Add(dispenseReturn);
}

public sealed class ControlledRegisterRepository(FFSDbContext db) : IControlledRegisterRepository
{
    public async Task<(IReadOnlyList<ControlledEntry> Items, int Total)> ListAsync(
        Guid? branchId,
        int skip,
        int take,
        CancellationToken cancellationToken = default)
    {
        var query = db.ControlledRegister
            .AsNoTracking()
            .Include(x => x.Medicine)
            .Include(x => x.Patient)
            .Include(x => x.Doctor)
            .AsQueryable();

        if (branchId is { } branch)
        {
            query = query.Where(x => x.BranchId == branch);
        }

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(x => x.LoggedAt)
            .Skip(skip)
            .Take(take)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public void Add(ControlledEntry entry) => db.ControlledRegister.Add(entry);
}

public sealed class DispensingQuery(FFSDbContext db) : IDispensingQuery
{
    public async Task<DispensingKpiInputs> KpiInputsAsync(
        Guid? branchId,
        DateTimeOffset dayStart,
        CancellationToken cancellationToken = default)
    {
        var prescriptions = db.Prescriptions.AsNoTracking().AsQueryable();
        var dispenses = db.Dispenses.AsNoTracking().AsQueryable();
        var returns = db.DispenseReturns.AsNoTracking().AsQueryable();
        var controlled = db.ControlledRegister.AsNoTracking().AsQueryable();

        if (branchId is { } branch)
        {
            prescriptions = prescriptions.Where(x => x.BranchId == branch);
            dispenses = dispenses.Where(x => x.BranchId == branch);
            returns = returns.Where(x => x.BranchId == branch);
            controlled = controlled.Where(x => x.BranchId == branch);
        }

        var dispensedToday = await dispenses
            .Where(x => x.DispensedAt >= dayStart)
            .Select(x => x.Total)
            .ToListAsync(cancellationToken);

        var returnsToday = await returns
            .Where(x => x.LoggedAt >= dayStart)
            .Select(x => x.Refund)
            .ToListAsync(cancellationToken);

        var pending = await prescriptions
            .CountAsync(x =>
                x.Status == PrescriptionStatuses.Pending ||
                x.Status == PrescriptionStatuses.Partial,
                cancellationToken);

        var partial = await prescriptions
            .CountAsync(x => x.Status == PrescriptionStatuses.Partial, cancellationToken);

        var controlledToday = await controlled
            .CountAsync(x => x.LoggedAt >= dayStart, cancellationToken);

        return new DispensingKpiInputs(
            pending,
            partial,
            dispensedToday,
            controlledToday,
            returnsToday);
    }
}
