using FFS.Implementation.Interfaces;
using FFS.Implementation.Interfaces.Common;
using FFS.Implementation.Interfaces.Billing;
using FFS.Infrastructure.Models.Billing;
using FFS.Implementation.Interfaces.Core;
using FFS.Implementation.Interfaces.Dispensing;
using FFS.Implementation.Interfaces.Platform;
using FFS.Implementation.Interfaces.Inventory;
using FFS.Infrastructure.Models.Dispensing;
using FFS.Infrastructure.Models.Inventory;
using FFS.Implementation.Services.Common;
using FFS.Implementation.DTOs.Dispensing;
using FFS.Shared.Api;
using FFS.Shared.Authentication;
using FFS.Shared.Constants;
using FFS.Shared.Domain;
using FFS.Shared.Exceptions;
using FFS.Shared.Time;

namespace FFS.Implementation.Services.Dispensing;

public sealed class DispensingService(
    IDoctorRepository doctorStore,
    IPatientRepository patientStore,
    IPrescriptionRepository prescriptionStore,
    IDispenseRepository dispenseStore,
    IInvoiceRepository invoiceStore,
    IDispenseLineQuery dispenseLines,
    IDispenseReturnRepository returnStore,
    IControlledRegisterRepository controlledStore,
    IDispensingQuery dispensing,
    DrugInteractionCatalog interactionCatalog,
    IMedicineRepository medicineStore,
    IBatchRepository batchStore,
    IBranchRepository branchStore,
    ISettingsRepository settingsStore,
    IBranchLookup branchLookup,
    IStaffLookup staff,
    ICurrentUserService currentUser,
    IDocumentNumberGenerator numbers,
    IAuditWriter audit,
    IClock clock,
    IStoredFileRepository fileStore,
    IUnitOfWork unitOfWork) : IDispensingService
{
    public async Task<PagedResult<DoctorDto>> ListDoctorsAsync(
        PageRequest page,
        string? search,
        CancellationToken cancellationToken)
    {
        var (doctors, total) = await doctorStore.ListAsync(
            search,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        return PagedResult<DoctorDto>.From(
            doctors.Select(MapDoctor).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<DoctorDto> CreateDoctorAsync(
        DoctorRequest request,
        CancellationToken cancellationToken)
    {
        var doctor = new Doctor
        {
            Code = await numbers.NextAsync(DocumentDefaults.Doctor, cancellationToken)
        };

        Apply(doctor, request);
        doctorStore.Add(doctor);

        audit.Write("Doctor added", "Doctor", doctor.Id.ToString(),
            $"{doctor.Name} ({doctor.Specialty}) was added to the prescriber list.",
            AuditCategories.Clinical, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapDoctor(doctor);
    }

    public async Task<DoctorDto> UpdateDoctorAsync(
        Guid id,
        DoctorRequest request,
        CancellationToken cancellationToken)
    {
        var doctor = await doctorStore.FindAsync(id, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The doctor was not found.");

        Apply(doctor, request);
        audit.Write("Doctor updated", "Doctor", doctor.Id.ToString(),
            $"{doctor.Name} details were updated.",
            AuditCategories.Clinical, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapDoctor(doctor);
    }

    public async Task<PagedResult<PatientDto>> ListPatientsAsync(
        PageRequest page,
        string? search,
        CancellationToken cancellationToken)
    {
        var (patients, total) = await patientStore.ListAsync(
            search,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        return PagedResult<PatientDto>.From(
            patients.Select(MapPatient).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<PatientDto> GetPatientAsync(Guid id, CancellationToken cancellationToken)
    {
        var patient = await patientStore.FindAsync(id, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The patient was not found.");

        return MapPatient(patient);
    }

    public async Task<PatientDto> CreatePatientAsync(
        PatientRequest request,
        CancellationToken cancellationToken)
    {
        ValidatePatient(request);

        var patient = new Patient
        {
            Code = await numbers.NextAsync(DocumentDefaults.Patient, cancellationToken)
        };

        Apply(patient, request);
        patientStore.Add(patient);

        audit.Write("Patient registered", "Patient", patient.Id.ToString(),
            $"{patient.Name} ({patient.Code}) was registered.",
            AuditCategories.Clinical, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapPatient(patient);
    }

    public async Task<PatientDto> UpdatePatientAsync(
        Guid id,
        PatientRequest request,
        CancellationToken cancellationToken)
    {
        ValidatePatient(request);

        var patient = await patientStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The patient was not found.");

        Apply(patient, request);
        audit.Write("Patient updated", "Patient", patient.Id.ToString(),
            $"{patient.Name} details were updated.",
            AuditCategories.Clinical, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapPatient(patient);
    }

    public async Task<PagedResult<PrescriptionDto>> ListPrescriptionsAsync(
        PageRequest page,
        string? status,
        Guid? patientId,
        Guid? branchId,
        string? search,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var (prescriptions, total) = await prescriptionStore.ListAsync(
            status,
            patientId,
            scope,
            search,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var context = await ContextAsync([], prescriptions, [], cancellationToken);
        return PagedResult<PrescriptionDto>.From(
            prescriptions.Select(prescription => MapPrescription(prescription, context)).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<PrescriptionDto> GetPrescriptionAsync(Guid id, CancellationToken cancellationToken)
    {
        var prescription = await prescriptionStore.FindAsync(id, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The prescription was not found.");

        EnsurePrescriptionVisible(prescription);
        var context = await ContextAsync([], [prescription], [], cancellationToken);
        return MapPrescription(prescription, context);
    }

    public async Task<PrescriptionDto> CreatePrescriptionAsync(
        CreatePrescriptionRequest request,
        CancellationToken cancellationToken)
    {
        var branchId = ServiceHelpers.ResolveBranch(currentUser, null);
        await ServiceHelpers.LoadBranchAsync(branchStore, branchId, cancellationToken);

        var (patient, doctor) = await ValidatePrescriptionAsync(request, cancellationToken);

        var prescription = new Prescription
        {
            Number = await numbers.NextAsync(DocumentDefaults.Prescription, cancellationToken),
            PatientId = patient.Id,
            DoctorId = doctor.Id,
            BranchId = branchId,
            IssuedAt = request.IssuedAt,
            UploadedFile = request.UploadedFile?.Trim(),
            AttachmentId = request.AttachmentId,
            Status = PrescriptionStatuses.Pending,
            Note = request.Note?.Trim() ?? string.Empty
        };

        foreach (var line in request.Lines)
        {
            prescription.Lines.Add(new PrescriptionLine
            {
                MedicineId = line.MedicineId,
                Quantity = line.Quantity,
                Instruction = line.Instruction?.Trim() ?? string.Empty
            });
        }

        prescriptionStore.Add(prescription);

        audit.Write("Prescription recorded", "Prescription", prescription.Id.ToString(),
            $"{prescription.Number} for {patient.Name} with {request.Lines.Count} line(s).",
            AuditCategories.Clinical, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetPrescriptionAsync(prescription.Id, cancellationToken);
    }

    public async Task<DoctorDto> ArchiveDoctorAsync(Guid id, CancellationToken cancellationToken)
    {
        var doctor = await doctorStore.FindAsync(id, tracking: true, cancellationToken)
            ?? throw new AppNotFoundException("The doctor was not found.");

        doctor.IsArchived = true;
        audit.Write("Doctor archived", "Doctor", doctor.Id.ToString(),
            $"{doctor.Name} was archived; existing prescriptions keep the reference.",
            AuditCategories.Clinical, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapDoctor(doctor);
    }

    public async Task<PatientDto> ArchivePatientAsync(Guid id, CancellationToken cancellationToken)
    {
        var patient = await patientStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The patient was not found.");

        patient.IsArchived = true;
        audit.Write("Patient archived", "Patient", patient.Id.ToString(),
            $"{patient.Name} ({patient.Code}) was archived.",
            AuditCategories.Clinical, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return MapPatient(patient);
    }

    public async Task<PrescriptionDto> UpdatePrescriptionAsync(
        Guid id,
        CreatePrescriptionRequest request,
        CancellationToken cancellationToken)
    {
        var prescription = await prescriptionStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The prescription was not found.");

        if (!string.Equals(prescription.Status, PrescriptionStatuses.Pending, StringComparison.OrdinalIgnoreCase))
        {
            throw new BusinessRuleAppException("Only a pending prescription can be edited.");
        }

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) && currentUser.BranchId != prescription.BranchId)
        {
            throw new ForbiddenAppException("You can only edit prescriptions recorded at your branch.");
        }

        var (patient, doctor) = await ValidatePrescriptionAsync(request, cancellationToken);

        prescription.PatientId = patient.Id;
        prescription.DoctorId = doctor.Id;
        prescription.IssuedAt = request.IssuedAt;
        prescription.UploadedFile = request.UploadedFile?.Trim();
        prescription.AttachmentId = request.AttachmentId;
        prescription.Note = request.Note?.Trim() ?? string.Empty;

        var wanted = request.Lines.ToDictionary(line => line.MedicineId);
        foreach (var stale in prescription.Lines.Where(line => !wanted.ContainsKey(line.MedicineId)).ToList())
        {
            prescription.Lines.Remove(stale);
        }

        foreach (var line in request.Lines)
        {
            var existing = prescription.Lines.FirstOrDefault(x => x.MedicineId == line.MedicineId);
            if (existing is null)
            {
                prescription.Lines.Add(new PrescriptionLine
                {
                    MedicineId = line.MedicineId,
                    Quantity = line.Quantity,
                    Instruction = line.Instruction?.Trim() ?? string.Empty
                });
            }
            else
            {
                existing.Quantity = line.Quantity;
                existing.Instruction = line.Instruction?.Trim() ?? string.Empty;
            }
        }

        audit.Write("Prescription updated", "Prescription", prescription.Id.ToString(),
            $"{prescription.Number} edited before verification ({request.Lines.Count} line(s)).",
            AuditCategories.Clinical, AuditSeverities.Info, prescription.Number);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetPrescriptionAsync(id, cancellationToken);
    }

    private async Task<(Patient Patient, Doctor Doctor)> ValidatePrescriptionAsync(
        CreatePrescriptionRequest request,
        CancellationToken cancellationToken)
    {
        if (request.Lines.Count == 0)
        {
            throw new ValidationAppException("lines", "Add at least one medicine to the prescription.");
        }

        if (request.Lines.Any(line => line.Quantity <= 0))
        {
            throw new ValidationAppException("lines", "Every quantity must be greater than zero.");
        }

        if (request.Lines.Select(line => line.MedicineId).Distinct().Count() != request.Lines.Count)
        {
            throw new ValidationAppException("lines", "Each medicine can only appear once.");
        }

        if (request.IssuedAt > clock.Today)
        {
            throw new ValidationAppException("issuedAt", "The issue date cannot be in the future.");
        }

        if (request.AttachmentId is { } attachmentId &&
            await fileStore.FindVisibleAsync(attachmentId, FileScope.For(currentUser), cancellationToken) is null)
        {
            throw new ValidationAppException("attachmentId", "The attached file was not found. Upload it again.");
        }

        var patient = await patientStore.FindAsync(request.PatientId, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("patientId", "Choose a registered patient.");

        var doctor = await doctorStore.FindAsync(request.DoctorId, cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("doctorId", "Choose a registered doctor.");

        var medicineIds = request.Lines.Select(line => line.MedicineId).Distinct().ToList();
        var medicineCount = (await medicineStore.ListByIdsAsync(
            medicineIds,
            cancellationToken: cancellationToken)).Count;
        if (medicineCount != medicineIds.Count)
        {
            throw new ValidationAppException("lines", "One or more medicines no longer exist.");
        }

        return (patient, doctor);
    }

    public async Task<PrescriptionDto> VerifyPrescriptionAsync(Guid id, CancellationToken cancellationToken)
    {
        var prescription = await prescriptionStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The prescription was not found.");

        EnsurePrescriptionVisible(prescription);
        prescription.Verify(currentUser.RequireUserId(), clock.UtcNow);

        audit.Write("Prescription verified", "Prescription", prescription.Id.ToString(),
            $"{prescription.Number} was verified.",
            AuditCategories.Clinical, AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetPrescriptionAsync(id, cancellationToken);
    }

    public async Task<PrescriptionDto> CancelPrescriptionAsync(Guid id, CancellationToken cancellationToken)
    {
        var prescription = await prescriptionStore.FindAsync(id, tracking: true, cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The prescription was not found.");

        EnsurePrescriptionVisible(prescription);
        prescription.Cancel();

        audit.Write("Prescription cancelled", "Prescription", prescription.Id.ToString(),
            $"{prescription.Number} was cancelled.",
            AuditCategories.Clinical, AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetPrescriptionAsync(id, cancellationToken);
    }

    public async Task<IReadOnlyList<InteractionWarningDto>> InteractionsAsync(
        Guid prescriptionId,
        CancellationToken cancellationToken)
    {
        var prescription = await prescriptionStore.FindAsync(
                prescriptionId,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The prescription was not found.");

        EnsurePrescriptionVisible(prescription);

        var patient = await patientStore.FindAsync(
            prescription.PatientId,
            cancellationToken: cancellationToken);

        var warnings = new List<InteractionWarningDto>();

        if (patient is not null)
        {
            foreach (var line in prescription.Lines)
            {
                var medicine = line.Medicine;
                if (medicine is null)
                {
                    continue;
                }

                foreach (var allergy in patient.Allergies)
                {
                    if (string.IsNullOrWhiteSpace(allergy.Name))
                    {
                        continue;
                    }

                    if (Matches(medicine.Generic, allergy.Name) || Matches(medicine.Brand, allergy.Name))
                    {
                        warnings.Add(new InteractionWarningDto
                        {
                            Level = "danger",
                            Title = $"Allergy: {allergy.Name}",
                            Detail = $"{medicine.Generic} {medicine.Strength} conflicts with a recorded allergy.".Trim()
                        });
                    }
                }
            }
        }

        foreach (var group in prescription.Lines
                     .Where(line => line.Medicine is not null)
                     .GroupBy(line => line.Medicine!.Generic, StringComparer.OrdinalIgnoreCase)
                     .Where(group => group.Count() > 1))
        {
            warnings.Add(new InteractionWarningDto
            {
                Level = "warning",
                Title = "Duplicate therapy",
                Detail = $"{group.Key} appears more than once on this prescription."
            });
        }

        foreach (var line in prescription.Lines.Where(line =>
                     line.Medicine is not null &&
                     !string.IsNullOrWhiteSpace(line.Medicine!.ControlledSchedule)))
        {
            warnings.Add(new InteractionWarningDto
            {
                Level = "warning",
                Title = "Controlled medicine",
                Detail = $"{line.Medicine!.Generic} is {line.Medicine.ControlledSchedule} and is logged in the controlled register."
            });
        }

        warnings.AddRange(interactionCatalog.Check(prescription.Lines
            .Where(line => line.Medicine is not null)
            .Select(line => new PrescribedDrug(line.Medicine!.Sku, line.Medicine.Generic))));
        return warnings;
    }

    public async Task<PagedResult<DispenseDto>> ListDispensesAsync(
        PageRequest page,
        Guid? branchId,
        Guid? patientId,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var (dispenses, total) = await dispenseStore.ListAsync(
            scope,
            patientId,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var context = await ContextAsync(dispenses, [], [], cancellationToken);
        return PagedResult<DispenseDto>.From(
            dispenses.Select(dispense => MapDispense(dispense, context)).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<DispenseDto> GetDispenseAsync(Guid id, CancellationToken cancellationToken)
    {
        var dispense = await dispenseStore.FindAsync(id, cancellationToken)
            ?? throw new AppNotFoundException("The dispense record was not found.");

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) &&
            currentUser.BranchId != dispense.BranchId)
        {
            throw new ForbiddenAppException("This dispense record belongs to another branch.");
        }

        var context = await ContextAsync([dispense], [], [], cancellationToken);
        return MapDispense(dispense, context);
    }

    public async Task<DispenseDto> CreateDispenseAsync(
        CreateDispenseRequest request,
        CancellationToken cancellationToken)
    {
        var prescription = await prescriptionStore.FindAsync(
                request.PrescriptionId,
                tracking: true,
                cancellationToken: cancellationToken)
            ?? throw new AppNotFoundException("The prescription was not found.");

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) &&
            currentUser.BranchId != prescription.BranchId)
        {
            throw new ForbiddenAppException("You can only dispense prescriptions from your branch.");
        }

        if (request.BranchId is { } requestedBranch && requestedBranch != prescription.BranchId)
        {
            throw new ValidationAppException("branchId", "The dispense must happen at the prescribing branch.");
        }

        prescription.EnsureDispensable();
        if (prescription.VerifiedAt is null)
        {
            throw new BusinessRuleAppException("Verify the prescription before dispensing.");
        }

        if (request.Lines.Count == 0)
        {
            throw new ValidationAppException("lines", "Select at least one medicine to dispense.");
        }

        var requests = prescription.ValidateDispense(
            request.Lines.Select(line => (line.MedicineId, line.Quantity)).ToList());

        var medicineIds = requests.Keys.ToList();
        var batches = await batchStore.ListAvailableAsync(
            prescription.BranchId,
            medicineIds,
            clock.Today,
            cancellationToken);

        var settings = await settingsStore.FindAsync(cancellationToken: cancellationToken);
        var taxRate = settings?.VatRate ?? AppDefaults.VatRate;
        var dispensedAt = clock.UtcNow;

        var dispense = new Dispense
        {
            Number = await numbers.NextAsync(DocumentDefaults.Dispense, cancellationToken),
            ReceiptNumber = await numbers.NextAsync(DocumentDefaults.Receipt, cancellationToken),
            PrescriptionId = prescription.Id,
            PatientId = prescription.PatientId,
            BranchId = prescription.BranchId,
            Pharmacist = currentUser.Name ?? "Pharmacist",
            PharmacistUserId = currentUser.RequireUserId(),
            DispensedAt = dispensedAt,
            TaxRate = taxRate,
            Note = request.Note?.Trim() ?? string.Empty
        };

        foreach (var line in prescription.Lines.Where(x => requests.ContainsKey(x.MedicineId)))
        {
            var required = requests[line.MedicineId];
            var remaining = required;

            foreach (var batch in batches.Where(x => x.MedicineId == line.MedicineId))
            {
                if (remaining <= 0)
                {
                    break;
                }

                var take = Math.Min(batch.QuantityOnHand, remaining);
                batch.QuantityOnHand -= take;
                remaining -= take;

                var lineTotal = MoneyMath.Round(take * line.Medicine!.UnitPrice);
                dispense.Lines.Add(new DispenseLine
                {
                    MedicineId = line.MedicineId,
                    BatchId = batch.Id,
                    BatchNo = batch.BatchNo,
                    Quantity = take,
                    UnitPrice = line.Medicine.UnitPrice,
                    LineTotal = lineTotal
                });
            }

            if (remaining > 0)
            {
                throw new BusinessRuleAppException(
                    $"Not enough {line.Medicine!.Generic} {line.Medicine.Strength} in stock to dispense {required} unit(s).");
            }
        }

        dispense.Subtotal = MoneyMath.Round(dispense.Lines.Sum(x => x.LineTotal));
        dispense.Tax = MoneyMath.TaxOn(dispense.Subtotal, taxRate);
        dispense.Total = MoneyMath.Round(dispense.Subtotal + dispense.Tax);

        prescription.ApplyDispense(requests);

        dispenseStore.Add(dispense);

        var invoice = new Invoice
        {
            Number = await numbers.NextAsync(DocumentDefaults.Invoice, cancellationToken),
            BranchId = dispense.BranchId,
            DispenseId = dispense.Id,
            CustomerName = prescription.Patient.Name,
            IssuedAt = clock.Today,
            DueAt = clock.Today,
            Subtotal = dispense.Subtotal,
            TaxRate = dispense.TaxRate,
            Tax = dispense.Tax,
            PatientDue = dispense.Total,
            Note = $"Prescription {prescription.Number}"
        };
        foreach (var group in dispense.Lines.GroupBy(line => new { line.MedicineId, line.UnitPrice }))
        {
            invoice.Lines.Add(new InvoiceLine
            {
                MedicineId = group.Key.MedicineId,
                Quantity = group.Sum(line => line.Quantity),
                UnitPrice = group.Key.UnitPrice,
                LineTotal = group.Sum(line => line.LineTotal)
            });
        }
        invoiceStore.Add(invoice);
        audit.Write("Invoice issued from dispensing", "Invoice", invoice.Id.ToString(),
            $"Invoice {invoice.Number} created from dispense {dispense.Number}.",
            AuditCategories.Finance, reference: invoice.Number);

        var stockBefore = await batchStore.OnHandByMedicineAsync(
            prescription.BranchId,
            medicineIds,
            cancellationToken);

        var runningBalance = new Dictionary<Guid, int>();
        foreach (var line in dispense.Lines)
        {
            var medicine = prescription.Lines
                .FirstOrDefault(x => x.MedicineId == line.MedicineId)?.Medicine;

            if (medicine is null || string.IsNullOrWhiteSpace(medicine.ControlledSchedule))
            {
                continue;
            }

            var balance = runningBalance.TryGetValue(medicine.Id, out var previous)
                ? previous
                : stockBefore.GetValueOrDefault(medicine.Id);
            balance -= line.Quantity;
            runningBalance[medicine.Id] = balance;

            controlledStore.Add(new ControlledEntry
            {
                MedicineId = medicine.Id,
                Schedule = medicine.ControlledSchedule,
                Direction = "Dispensed",
                Quantity = line.Quantity,
                PatientId = prescription.PatientId,
                DoctorId = prescription.DoctorId,
                Pharmacist = dispense.Pharmacist,
                PharmacistUserId = dispense.PharmacistUserId,
                PrescriptionId = prescription.Id,
                PrescriptionNumber = prescription.Number,
                DispenseId = dispense.Id,
                BranchId = prescription.BranchId,
                LoggedAt = dispensedAt,
                BalanceAfter = Math.Max(0, balance)
            });
        }

        var controlled = dispense.Lines.Any(line => prescription.Lines
            .Any(x => x.MedicineId == line.MedicineId &&
                      !string.IsNullOrWhiteSpace(x.Medicine!.ControlledSchedule)));

        audit.Write("Prescription dispensed", "Dispense", dispense.Id.ToString(),
            $"{dispense.Number} from {prescription.Number}: {dispense.Lines.Sum(x => x.Quantity)} unit(s), total {dispense.Total}.",
            AuditCategories.Clinical,
            controlled ? AuditSeverities.Warning : AuditSeverities.Info);

        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await GetDispenseAsync(dispense.Id, cancellationToken);
    }

    public async Task<IReadOnlyList<ReturnableItemDto>> ReturnablesAsync(
        Guid patientId,
        CancellationToken cancellationToken)
    {
        var lines = await dispenseLines.ListForPatientAsync(patientId, cancellationToken);
        var returned = await returnStore.ListForPatientAsync(patientId, cancellationToken);

        return lines
            .GroupBy(x => new { x.MedicineId, x.BatchId })
            .Select(group =>
            {
                var latest = group.OrderByDescending(x => x.Dispense.DispensedAt).First();
                var dispensed = group.Sum(x => x.Quantity);
                var returns = returned
                    .Where(x => x.MedicineId == group.Key.MedicineId && x.BatchId == group.Key.BatchId)
                    .Sum(x => x.Quantity);

                return new ReturnableItemDto
                {
                    MedicineId = group.Key.MedicineId,
                    MedicineName = latest.Medicine?.Generic ?? string.Empty,
                    Strength = latest.Medicine?.Strength ?? string.Empty,
                    BatchId = group.Key.BatchId,
                    BatchNo = latest.BatchNo,
                    UnitPrice = latest.UnitPrice,
                    TaxRate = latest.Dispense.TaxRate,
                    Dispensed = dispensed,
                    Returned = returns,
                    Available = Math.Max(0, dispensed - returns)
                };
            })
            .Where(x => x.Available > 0)
            .OrderBy(x => x.MedicineName)
            .ToList();
    }

    public async Task<PagedResult<DispenseReturnDto>> ListReturnsAsync(
        PageRequest page,
        Guid? patientId,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var (returns, total) = await returnStore.ListAsync(
            scope,
            patientId,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        var users = await UserNamesAsync(
            returns.Select(x => (Guid?)x.LoggedByUserId),
            cancellationToken);
        return PagedResult<DispenseReturnDto>.From(
            returns
                .Select(item => MapReturn(
                    item,
                    users.GetValueOrDefault(item.LoggedByUserId)))
                .ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<DispenseReturnDto> CreateReturnAsync(
        CreateDispenseReturnRequest request,
        CancellationToken cancellationToken)
    {
        if (request.Quantity <= 0)
        {
            throw new ValidationAppException("quantity", "Quantity must be greater than zero.");
        }

        if (!DispenseReturnReasons.IsValid(request.Reason))
        {
            throw new ValidationAppException("reason", "Choose a supported return reason.");
        }

        if (!ReturnDispositions.IsValid(request.Disposition))
        {
            throw new ValidationAppException("disposition", "Choose Restock, Quarantine or Destroy.");
        }

        if (!RefundMethods.IsValid(request.RefundMethod))
        {
            throw new ValidationAppException(
                "refundMethod",
                "Choose Cash, Original payment or Store credit.");
        }

        var patient = await patientStore.FindAsync(
                request.PatientId,
                includeArchived: true,
                cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("patientId", "Choose a registered patient.");

        var returned = await dispenseLines.ReturnedQuantityAsync(
            request.PatientId,
            request.MedicineId,
            request.BatchId,
            cancellationToken);

        var dispensedLines = (await dispenseLines.ListForPatientAsync(
                request.PatientId,
                cancellationToken))
            .Where(x => x.MedicineId == request.MedicineId && x.BatchId == request.BatchId)
            .ToList();

        if (dispensedLines.Count == 0)
        {
            throw new BusinessRuleAppException(
                "No matching dispense was found for this patient, medicine and batch.");
        }

        var available = dispensedLines.Sum(x => x.Quantity) - returned;
        if (request.Quantity > available)
        {
            throw new BusinessRuleAppException(
                $"Only {Math.Max(0, available)} unit(s) can still be returned.");
        }

        var batch = await batchStore.FindByIdAsync(
                request.BatchId,
                tracking: true,
                cancellationToken)
            ?? throw new ValidationAppException("batchId", "Choose an existing batch.");

        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) &&
            currentUser.BranchId != batch.BranchId)
        {
            throw new ForbiddenAppException("You can only return stock at your assigned branch.");
        }

        var medicine = await medicineStore.FindAsync(
                request.MedicineId,
                includeArchived: true,
                cancellationToken: cancellationToken)
            ?? throw new ValidationAppException("medicineId", "The medicine was not found.");

        var latest = dispensedLines.OrderByDescending(x => x.Dispense.DispensedAt).First();
        var disposition = ReturnDispositions.All.First(value =>
            string.Equals(value, request.Disposition, StringComparison.OrdinalIgnoreCase));
        var refundMethod = RefundMethods.All.First(value =>
            string.Equals(value, request.RefundMethod, StringComparison.OrdinalIgnoreCase));

        if (string.Equals(disposition, ReturnDispositions.Restock, StringComparison.OrdinalIgnoreCase))
        {
            if (batch.Expiry < clock.Today)
            {
                throw new BusinessRuleAppException(
                    "Expired stock cannot be restocked. Choose Quarantine or Destroy.");
            }

            batch.QuantityOnHand += request.Quantity;
        }
        else if (string.Equals(disposition, ReturnDispositions.Quarantine, StringComparison.OrdinalIgnoreCase))
        {
            batch.Quarantined = true;
        }

        var lineAmount = MoneyMath.Round(request.Quantity * latest.UnitPrice);
        var tax = MoneyMath.TaxOn(lineAmount, latest.Dispense.TaxRate);
        var controlled = !string.IsNullOrWhiteSpace(medicine.ControlledSchedule);

        var dispenseReturn = new DispenseReturn
        {
            Number = await numbers.NextAsync(DocumentDefaults.DispenseReturn, cancellationToken),
            PatientId = patient.Id,
            BranchId = batch.BranchId,
            MedicineId = medicine.Id,
            BatchId = batch.Id,
            BatchNo = batch.BatchNo,
            Quantity = request.Quantity,
            UnitPrice = latest.UnitPrice,
            TaxRate = latest.Dispense.TaxRate,
            Tax = tax,
            Refund = MoneyMath.Round(lineAmount + tax),
            Reason = DispenseReturnReasons.All.First(reason =>
                string.Equals(reason, request.Reason, StringComparison.OrdinalIgnoreCase)),
            Disposition = disposition,
            RefundMethod = refundMethod,
            Controlled = controlled,
            LoggedAt = clock.UtcNow,
            LoggedByUserId = currentUser.RequireUserId(),
            Note = request.Note?.Trim() ?? string.Empty
        };

        returnStore.Add(dispenseReturn);

        if (controlled)
        {
            var prescription = await prescriptionStore.FindAsync(
                latest.Dispense.PrescriptionId,
                cancellationToken: cancellationToken);

            controlledStore.Add(new ControlledEntry
            {
                MedicineId = medicine.Id,
                Schedule = medicine.ControlledSchedule,
                Direction = "Returned",
                Quantity = request.Quantity,
                PatientId = patient.Id,
                DoctorId = prescription?.DoctorId ?? Guid.Empty,
                Pharmacist = currentUser.Name ?? "Pharmacist",
                PharmacistUserId = currentUser.RequireUserId(),
                PrescriptionId = latest.Dispense.PrescriptionId,
                PrescriptionNumber = prescription?.Number ?? string.Empty,
                DispenseId = latest.DispenseId,
                BranchId = batch.BranchId,
                LoggedAt = clock.UtcNow,
                BalanceAfter = batch.QuantityOnHand,
                Note = $"{disposition} · {refundMethod}".Trim()
            });
        }

        audit.Write("Dispense returned", "DispenseReturn", dispenseReturn.Id.ToString(),
            $"{dispenseReturn.Number}: {request.Quantity} unit(s) of {medicine.Generic}, refund {dispenseReturn.Refund} ({refundMethod}).",
            AuditCategories.WriteOff,
            controlled ? AuditSeverities.Critical : AuditSeverities.Warning);

        await unitOfWork.SaveChangesAsync(cancellationToken);

        var saved = await returnStore.FindAsync(dispenseReturn.Id, cancellationToken)
            ?? throw new AppNotFoundException("The dispense return was not found.");

        return MapReturn(saved, currentUser.Name);
    }

    public async Task<PagedResult<ControlledEntryDto>> ListControlledEntriesAsync(
        PageRequest page,
        Guid? branchId,
        CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);

        var (entries, total) = await controlledStore.ListAsync(
            scope,
            (page.NormalizedPage - 1) * page.NormalizedPageSize,
            page.NormalizedPageSize,
            cancellationToken);

        return PagedResult<ControlledEntryDto>.From(
            entries.Select(MapControlled).ToList(),
            page.NormalizedPage,
            page.NormalizedPageSize,
            total);
    }

    public async Task<DispensingKpiDto> GetKpisAsync(Guid? branchId, CancellationToken cancellationToken)
    {
        var scope = ServiceHelpers.BranchFilter(currentUser, branchId);
        var dayStart = new DateTimeOffset(
            clock.Today.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);

        var inputs = await dispensing.KpiInputsAsync(scope, dayStart, cancellationToken);

        return new DispensingKpiDto
        {
            PendingPrescriptions = inputs.PendingPrescriptions,
            PartialPrescriptions = inputs.PartialPrescriptions,
            DispensedToday = inputs.DispensedTotalsToday.Count,
            RevenueToday = MoneyMath.Round(inputs.DispensedTotalsToday.Sum()),
            ControlledToday = inputs.ControlledToday,
            ReturnsToday = inputs.RefundTotalsToday.Count,
            RefundToday = MoneyMath.Round(inputs.RefundTotalsToday.Sum())
        };
    }

    private static void Apply(Doctor doctor, DoctorRequest request)
    {
        doctor.Name = request.Name.Trim();
        doctor.Specialty = request.Specialty.Trim();
        doctor.Licence = request.Licence.Trim();
        doctor.Clinic = request.Clinic.Trim();
        doctor.Phone = request.Phone.Trim();
    }

    private void Apply(Patient patient, PatientRequest request)
    {
        patient.Name = request.Name.Trim();
        patient.Age = request.Age;
        patient.Sex = string.Equals(request.Sex, "Male", StringComparison.OrdinalIgnoreCase)
            ? "Male"
            : "Female";
        patient.Phone = request.Phone.Trim();
        patient.Notes = request.Notes?.Trim() ?? string.Empty;

        var allergies = Clean(request.Allergies);
        foreach (var existing in patient.Allergies
                     .Where(value => !allergies.Contains(value.Name, StringComparer.OrdinalIgnoreCase))
                     .ToList())
        {
            patient.Allergies.Remove(existing);
            patientStore.RemoveAllergy(existing);
        }

        var knownAllergies = patient.Allergies
            .Select(value => value.Name)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var allergy in allergies.Where(value => !knownAllergies.Contains(value)))
        {
            var entry = new PatientAllergy { PatientId = patient.Id, Name = allergy };
            patient.Allergies.Add(entry);
            patientStore.AddAllergy(entry);
        }

        var conditions = Clean(request.Conditions);
        foreach (var existing in patient.Conditions
                     .Where(value => !conditions.Contains(value.Name, StringComparer.OrdinalIgnoreCase))
                     .ToList())
        {
            patient.Conditions.Remove(existing);
            patientStore.RemoveCondition(existing);
        }

        var knownConditions = patient.Conditions
            .Select(value => value.Name)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var condition in conditions.Where(value => !knownConditions.Contains(value)))
        {
            var entry = new PatientCondition { PatientId = patient.Id, Name = condition };
            patient.Conditions.Add(entry);
            patientStore.AddCondition(entry);
        }
    }

    private static List<string> Clean(IReadOnlyList<string>? values) =>
        (values ?? [])
            .Where(value => !string.IsNullOrWhiteSpace(value))
            .Select(value => value.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

    private static void ValidatePatient(PatientRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            throw new ValidationAppException("name", "The patient name is required.");
        }

        if (request.Age is < 0 or > 130)
        {
            throw new ValidationAppException("age", "Enter an age between 0 and 130.");
        }

        if (!string.Equals(request.Sex, "Male", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(request.Sex, "Female", StringComparison.OrdinalIgnoreCase))
        {
            throw new ValidationAppException("sex", "Choose Female or Male.");
        }
    }

    private static bool Matches(string value, string allergy) =>
        value.Contains(allergy, StringComparison.OrdinalIgnoreCase) ||
        allergy.Contains(value, StringComparison.OrdinalIgnoreCase);

    private void EnsurePrescriptionVisible(Prescription prescription)
    {
        if (!currentUser.IsInRole(SystemRoles.SuperAdmin) &&
            currentUser.BranchId != prescription.BranchId)
        {
            throw new ForbiddenAppException("This prescription belongs to another branch.");
        }
    }

    private async Task<MappingContext> ContextAsync(
        IReadOnlyCollection<Dispense> dispenses,
        IReadOnlyCollection<Prescription> prescriptions,
        IReadOnlyCollection<DispenseReturn> returns,
        CancellationToken cancellationToken)
    {
        var branchIds = dispenses.Select(x => x.BranchId)
            .Concat(prescriptions.Select(x => x.BranchId))
            .Concat(returns.Select(x => x.BranchId))
            .Distinct()
            .ToList();

        var userIds = prescriptions
            .Select(x => x.VerifiedByUserId)
            .Concat(returns.Select(x => (Guid?)x.LoggedByUserId))
            .Where(x => x is not null)
            .Select(x => x!.Value)
            .Distinct()
            .ToList();

        var branches = await branchLookup.NamesAsync(branchIds, cancellationToken);
        var users = await UserNamesAsync(userIds.Select(id => (Guid?)id), cancellationToken);
        return new MappingContext(branches, users);
    }

    private Task<IReadOnlyDictionary<Guid, string>> UserNamesAsync(
        IEnumerable<Guid?> userIds,
        CancellationToken cancellationToken) =>
        staff.NamesAsync(
            userIds
                .Where(x => x is not null)
                .Select(x => x!.Value)
                .Distinct()
                .ToList(),
            cancellationToken);

    private static DoctorDto MapDoctor(Doctor doctor) => new()
    {
        Id = doctor.Id,
        Code = doctor.Code,
        Name = doctor.Name,
        Specialty = doctor.Specialty,
        Licence = doctor.Licence,
        Clinic = doctor.Clinic,
        Phone = doctor.Phone
    };

    private static PatientDto MapPatient(Patient patient) => new()
    {
        Id = patient.Id,
        Code = patient.Code,
        Name = patient.Name,
        Age = patient.Age,
        Sex = patient.Sex,
        Phone = patient.Phone,
        Notes = patient.Notes,
        Allergies = patient.Allergies.Select(x => x.Name).ToList(),
        Conditions = patient.Conditions.Select(x => x.Name).ToList()
    };

    private static PrescriptionDto MapPrescription(
        Prescription prescription,
        MappingContext context) => new()
    {
        Id = prescription.Id,
        Number = prescription.Number,
        PatientId = prescription.PatientId,
        PatientName = prescription.Patient?.Name ?? string.Empty,
        DoctorId = prescription.DoctorId,
        DoctorName = prescription.Doctor?.Name ?? string.Empty,
        BranchId = prescription.BranchId,
        BranchName = context.Branches.GetValueOrDefault(prescription.BranchId) ?? string.Empty,
        IssuedAt = prescription.IssuedAt,
        UploadedFile = prescription.UploadedFile,
        AttachmentId = prescription.AttachmentId,
        Status = prescription.Status,
        Note = prescription.Note,
        VerifiedByName = prescription.VerifiedByUserId is { } verifier
            ? context.Users.GetValueOrDefault(verifier)
            : null,
        VerifiedAt = prescription.VerifiedAt,
        Lines = prescription.Lines
            .Select(line => new PrescriptionLineDto
            {
                Id = line.Id,
                MedicineId = line.MedicineId,
                MedicineName = line.Medicine?.Generic ?? string.Empty,
                Strength = line.Medicine?.Strength ?? string.Empty,
                Quantity = line.Quantity,
                DispensedQty = line.DispensedQty,
                Instruction = line.Instruction
            })
            .ToList()
    };

    private static DispenseDto MapDispense(Dispense dispense, MappingContext context) => new()
    {
        Id = dispense.Id,
        Number = dispense.Number,
        ReceiptNumber = dispense.ReceiptNumber,
        InvoiceId = dispense.Invoice?.Id,
        InvoiceNumber = dispense.Invoice?.Number,
        PrescriptionId = dispense.PrescriptionId,
        PrescriptionNumber = dispense.Prescription?.Number ?? string.Empty,
        PatientId = dispense.PatientId,
        PatientName = dispense.Patient?.Name ?? string.Empty,
        BranchId = dispense.BranchId,
        BranchName = context.Branches.GetValueOrDefault(dispense.BranchId) ?? string.Empty,
        Pharmacist = dispense.Pharmacist,
        DispensedAt = dispense.DispensedAt,
        Subtotal = dispense.Subtotal,
        TaxRate = dispense.TaxRate,
        Tax = dispense.Tax,
        Total = dispense.Total,
        Note = dispense.Note,
        Lines = dispense.Lines
            .Select(line => new DispenseLineDto
            {
                Id = line.Id,
                MedicineId = line.MedicineId,
                MedicineName = line.Medicine?.Generic ?? string.Empty,
                Strength = line.Medicine?.Strength ?? string.Empty,
                BatchId = line.BatchId,
                BatchNo = line.BatchNo,
                Quantity = line.Quantity,
                UnitPrice = line.UnitPrice,
                LineTotal = line.LineTotal
            })
            .ToList()
    };

    private static DispenseReturnDto MapReturn(DispenseReturn item, string? loggedByName) => new()
    {
        Id = item.Id,
        Number = item.Number,
        PatientId = item.PatientId,
        PatientName = item.Patient?.Name ?? string.Empty,
        MedicineId = item.MedicineId,
        MedicineName = item.Medicine?.Generic ?? string.Empty,
        BatchId = item.BatchId,
        BatchNo = item.BatchNo,
        Quantity = item.Quantity,
        UnitPrice = item.UnitPrice,
        TaxRate = item.TaxRate,
        Tax = item.Tax,
        Refund = item.Refund,
        Reason = item.Reason,
        Disposition = item.Disposition,
        RefundMethod = item.RefundMethod,
        Controlled = item.Controlled,
        LoggedAt = item.LoggedAt,
        LoggedByName = loggedByName ?? string.Empty,
        Note = item.Note
    };

    private static ControlledEntryDto MapControlled(ControlledEntry entry) => new()
    {
        Id = entry.Id,
        MedicineId = entry.MedicineId,
        MedicineName = entry.Medicine?.Generic ?? string.Empty,
        Schedule = entry.Schedule,
        Direction = entry.Direction,
        Quantity = entry.Quantity,
        PatientId = entry.PatientId,
        PatientName = entry.Patient?.Name ?? string.Empty,
        DoctorId = entry.DoctorId,
        DoctorName = entry.Doctor?.Name ?? string.Empty,
        Pharmacist = entry.Pharmacist,
        PrescriptionId = entry.PrescriptionId,
        PrescriptionNumber = entry.PrescriptionNumber,
        DispenseId = entry.DispenseId,
        BranchId = entry.BranchId,
        LoggedAt = entry.LoggedAt,
        BalanceAfter = entry.BalanceAfter,
        Note = entry.Note
    };

    private sealed record MappingContext(
        IReadOnlyDictionary<Guid, string> Branches,
        IReadOnlyDictionary<Guid, string> Users);
}
