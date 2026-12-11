import { Injectable, computed, inject } from '@angular/core';
import { Batch, InventoryStore, Medicine, daysUntil } from './inventory';
import { forkJoin, map, of } from 'rxjs';
import { ApiClient } from './api/api-client';
import type {
  ControlledEntryDto, CreateDispenseRequest, CreateDispenseReturnRequest, CreatePrescriptionRequest,
  DispenseDto, DispenseReturnDto, DoctorDto, DoctorRequest, InteractionWarningDto,
  PatientDto, PatientRequest, PrescriptionDto, ReturnableItemDto, StoredFileDto
} from './api/generated.models';
import { upsert, workspaceData } from './api/workspace-data';
import { SettingsStore } from './settings';

export type ControlledSchedule = 'Schedule II' | 'Schedule IV';

export type PrescriptionStatus = 'pending' | 'partial' | 'dispensed' | 'cancelled';

export type ReturnDisposition = 'Restock' | 'Quarantine' | 'Destroy';

export type RefundMethod = 'Cash' | 'Original payment' | 'Store credit';

export type DispenseReturnReason =
  | 'Customer changed mind'
  | 'Damaged after sale'
  | 'Wrong item dispensed'
  | 'Recall'
  | 'Adverse reaction';

export interface Doctor {
  id: string;
  name: string;
  specialty: string;
  license: string;
  clinic: string;
  phone: string;
}

export interface Patient {
  id: string;
  code: string;
  name: string;
  age: number;
  sex: 'Female' | 'Male';
  phone: string;
  allergies: string[];
  conditions: string[];
  notes: string;
}

export interface PrescriptionLine {
  id: string;
  medicineId: string;
  qty: number;
  dispensedQty: number;
  instruction: string;
}

export interface Prescription {
  attachmentId?: string | null;
  verifiedAt?: string | null;
  branchId?: string;
  id: string;
  number: string;
  patientId: string;
  doctorId: string;
  issuedAt: string;
  uploadedFile: string | null;
  status: PrescriptionStatus;
  lines: PrescriptionLine[];
  note: string;
}

export interface DispensedLine {
  medicineId: string;
  batchId: string;
  batchNo: string;
  qty: number;
  unitPrice: number;
}

export interface DispenseRecord {
  id: string;
  number: string;
  receiptNumber: string;
  invoiceId?: string | null;
  invoiceNumber?: string | null;
  prescriptionId: string;
  patientId: string;
  pharmacist: string;
  dispensedAt: string;
  lines: DispensedLine[];
  subtotal: number;
  taxRate: number;
  tax: number;
  total: number;
}

export interface ControlledEntry {
  id: string;
  medicineId: string;
  schedule: ControlledSchedule;
  direction: 'Dispensed' | 'Returned';
  qty: number;
  patientId: string;
  doctorId: string;
  pharmacist: string;
  prescriptionId: string;
  prescriptionNumber: string;
  dispenseId: string | null;
  loggedAt: string;
  balanceAfter: number;
  note: string;
}

export interface DispenseReturn {
  id: string;
  number: string;
  patientId: string;
  medicineId: string;
  batchId: string;
  batchNo: string;
  qty: number;
  unitPrice: number;
  taxRate: number;
  tax: number;
  refund: number;
  reason: DispenseReturnReason;
  disposition: ReturnDisposition;
  refundMethod: RefundMethod;
  controlled: boolean;
  loggedAt: string;
  loggedBy: string;
  note: string;
}

export interface InteractionWarning {
  level: 'danger' | 'warning';
  title: string;
  detail: string;
}

export interface PatientDraft {
  name: string;
  age: number;
  sex: 'Female' | 'Male';
  phone: string;
  allergies: string;
  conditions: string;
  notes: string;
}

export interface PrescriptionLineDraft {
  medicineId: string;
  qty: number;
  instruction: string;
}

export interface PrescriptionDraft {
  attachmentId?: string | null;
  patientId: string;
  doctorId: string;
  issuedAt: string;
  uploadedFile: string;
  note: string;
  lines: PrescriptionLineDraft[];
}

export interface DispenseReturnDraft {
  patientId: string;
  medicineId: string;
  batchId: string;
  batchNo: string;
  qty: number;
  reason: DispenseReturnReason;
  disposition: ReturnDisposition;
  refundMethod: RefundMethod;
  note: string;
}

export interface ReturnableItem {
  medicineId: string;
  batchId: string;
  batchNo: string;
  unitPrice: number;
  taxRate: number;
  dispensed: number;
  returned: number;
  available: number;
}

export const DISPENSE_RETURN_REASONS: DispenseReturnReason[] = [
  'Customer changed mind',
  'Damaged after sale',
  'Wrong item dispensed',
  'Recall',
  'Adverse reaction'
];

export const REFUND_METHODS: RefundMethod[] = ['Cash', 'Original payment', 'Store credit'];

const MS_DAY = 86_400_000;

interface DispensingSnapshot {
  doctors: Doctor[];
  patients: Patient[];
  prescriptions: Prescription[];
  dispenses: DispenseRecord[];
  controlled: ControlledEntry[];
  returns: DispenseReturn[];
  warnings: Record<string, InteractionWarning[]>;
  returnables: Record<string, ReturnableItem[]>;
}

@Injectable({ providedIn: 'root' })
export class DispensingStore {
  readonly inventory = inject(InventoryStore);
  private readonly api = inject(ApiClient);
  private readonly settings = inject(SettingsStore);
  private readonly state = workspaceData<DispensingSnapshot>({
    doctors: [], patients: [], prescriptions: [], dispenses: [], controlled: [], returns: [],
    warnings: {}, returnables: {}
  });

  readonly loading = this.state.loading;
  readonly busy = this.state.busy;
  readonly error = this.state.error;
  readonly pharmacist = computed(() => this.state.user()?.name ?? '');
  readonly doctors = computed(() => this.state.data().doctors);
  readonly canManageClinical = computed(() => this.state.user()?.permissions.includes('prescriptions.verify') ?? false);
  readonly patients = computed(() => this.state.data().patients);
  readonly prescriptions = computed(() => this.state.data().prescriptions);
  readonly dispenses = computed(() => this.state.data().dispenses);
  readonly controlledEntries = computed(() => this.state.data().controlled);
  readonly returns = computed(() => this.state.data().returns);

  load(): Promise<void> {
    const user = this.state.user();
    const options = { params: { branchId: user?.branchId } };
    const canOverseeControlled = user?.permissions.includes('controlled.oversee');
    return this.state.load(() => forkJoin({
      doctors: this.api.allPages<DoctorDto>('dispensing/doctors'),
      patients: this.api.allPages<PatientDto>('dispensing/patients'),
      prescriptions: this.api.allPages<PrescriptionDto>('dispensing/prescriptions', options),
      dispenses: this.api.allPages<DispenseDto>('dispensing/dispenses', options),
      controlled: canOverseeControlled ? this.api.allPages<ControlledEntryDto>('dispensing/controlled-entries', options) : of([]),
      returns: this.api.allPages<DispenseReturnDto>('dispensing/returns', options)
    }).pipe(map(({ doctors, patients, prescriptions, dispenses, controlled, returns }) => ({
      doctors: doctors.map(mapDoctor),
      patients: patients.map(mapPatient),
      prescriptions: prescriptions.map(mapPrescription),
      dispenses: dispenses.map(mapDispense),
      controlled: controlled.map(mapControlled),
      returns: returns.map(mapDispenseReturn),
      warnings: this.state.data().warnings,
      returnables: this.state.data().returnables
    }))), 'Could not load dispensing.');
  }

  readonly awaitingCount = computed(
    () => this.prescriptions().filter((rx) => rx.status === 'pending').length
  );

  readonly partialCount = computed(
    () => this.prescriptions().filter((rx) => rx.status === 'partial').length
  );

  readonly weekDispenses = computed(() => {
    const cutoff = Date.now() - 7 * MS_DAY;
    return this.dispenses().filter(
      (record) => new Date(record.dispensedAt).getTime() >= cutoff
    );
  });

  readonly weekUnits = computed(() =>
    this.weekDispenses().reduce(
      (sum, record) => sum + record.lines.reduce((lineSum, line) => lineSum + line.qty, 0),
      0
    )
  );

  readonly weekValue = computed(() =>
    this.weekDispenses().reduce((sum, record) => sum + record.total, 0)
  );

  readonly vatRate = computed(() => this.settings.finance().vatRate);

  refundQuote(
    qty: number,
    unitPrice: number,
    taxRate: number
  ): { net: number; tax: number; total: number } {
    const net = Math.round(qty * unitPrice * 100) / 100;
    const tax = Math.round(((net * taxRate) / 100) * 100) / 100;
    return { net, tax, total: Math.round((net + tax) * 100) / 100 };
  }

  readonly controlledDispensed = computed(() =>
    this.controlledEntries().filter((entry) => entry.direction === 'Dispensed')
  );

  readonly controlledUnits = computed(() =>
    this.controlledDispensed().reduce((sum, entry) => sum + entry.qty, 0)
  );

  readonly controlledDrugCount = computed(
    () => new Set(this.controlledDispensed().map((entry) => entry.medicineId)).size
  );

  readonly returnsValue = computed(() =>
    this.returns().reduce((sum, item) => sum + item.refund, 0)
  );

  readonly quarantineCount = computed(
    () => this.returns().filter((item) => item.disposition !== 'Restock').length
  );

  readonly quarantineValue = computed(() =>
    this.returns()
      .filter((item) => item.disposition !== 'Restock')
      .reduce((sum, item) => sum + item.refund, 0)
  );

  patientById(id: string): Patient | undefined {
    return this.patients().find((patient) => patient.id === id);
  }

  doctorById(id: string): Doctor | undefined {
    return this.doctors().find((doctor) => doctor.id === id);
  }

  prescriptionById(id: string): Prescription | undefined {
    return this.prescriptions().find((rx) => rx.id === id);
  }

  controlledSchedule(medicineId: string): ControlledSchedule | undefined {
    const schedule = this.inventory.medicineById(medicineId)?.controlledSchedule;
    return schedule === "Schedule II" || schedule === "Schedule IV" ? schedule : undefined;
  }

  isControlled(medicineId: string): boolean {
    return !!this.controlledSchedule(medicineId);
  }

  statusLabel(status: PrescriptionStatus): string {
    switch (status) {
      case 'pending':
        return 'Awaiting dispensing';
      case 'partial':
        return 'Partially dispensed';
      case 'dispensed':
        return 'Dispensed';
      default:
        return 'Cancelled';
    }
  }

  statusVariant(status: PrescriptionStatus): 'info' | 'warning' | 'success' | 'neutral' {
    switch (status) {
      case 'pending':
        return 'info';
      case 'partial':
        return 'warning';
      case 'dispensed':
        return 'success';
      default:
        return 'neutral';
    }
  }

  outstandingQty(line: PrescriptionLine): number {
    return Math.max(line.qty - line.dispensedQty, 0);
  }

  rxUnits(rx: Prescription): number {
    return rx.lines.reduce((sum, line) => sum + line.qty, 0);
  }

  rxTotal(rx: Prescription): number {
    return rx.lines.reduce(
      (sum, line) => sum + line.qty * (this.inventory.medicineById(line.medicineId)?.unitPrice ?? 0),
      0
    );
  }

  activeForPatient(patientId: string): Prescription[] {
    return this.prescriptions().filter(
      (rx) =>
        rx.patientId === patientId && (rx.status === 'pending' || rx.status === 'partial')
    );
  }

  dispensesForPatient(patientId: string): DispenseRecord[] {
    return this.dispenses()
      .filter((record) => record.patientId === patientId)
      .sort((a, b) => b.dispensedAt.localeCompare(a.dispensedAt));
  }

  lastDispensedAt(patientId: string): string | null {
    return this.dispensesForPatient(patientId)[0]?.dispensedAt ?? null;
  }

  planAllocation(medicineId: string, qty: number): { batch: Batch; qty: number }[] {
    let remaining = Math.max(qty, 0);
    const plan: { batch: Batch; qty: number }[] = [];

    for (const batch of this.inventory.batchesFor(medicineId)) {
      if (remaining <= 0) break;
      if (batch.quarantined || daysUntil(batch.expiry) < 0 || batch.qty <= 0) continue;
      const take = Math.min(batch.qty, remaining);
      plan.push({ batch, qty: take });
      remaining -= take;
    }

    return plan;
  }

  availableUnits(medicineId: string): number {
    return this.inventory
      .batchesFor(medicineId)
      .filter((batch) => !batch.quarantined && daysUntil(batch.expiry) >= 0)
      .reduce((sum, batch) => sum + batch.qty, 0);
  }

  shortages(rx: Prescription): { line: PrescriptionLine; missing: number }[] {
    return rx.lines
      .filter((line) => this.outstandingQty(line) > 0)
      .map((line) => ({
        line,
        missing: Math.max(this.outstandingQty(line) - this.availableUnits(line.medicineId), 0)
      }))
      .filter((entry) => entry.missing > 0);
  }

  canDispense(rx: Prescription): boolean {
    return (
      !!rx.verifiedAt && (rx.status === 'pending' || rx.status === 'partial') && this.shortages(rx).length === 0
    );
  }

  warningsFor(id: string): InteractionWarning[] {
    return this.state.data().warnings[id] ?? [];
  }

  async loadWarnings(id: string): Promise<boolean> {
    const result = await this.state.save(
      this.api.get<InteractionWarningDto[]>(`dispensing/prescriptions/${id}/interactions`),
      'Could not check prescription safety.', (items) => this.state.update((state) => ({
        ...state, warnings: { ...state.warnings, [id]: items.map((item) => ({ ...item, level: item.level === 'danger' ? 'danger' : 'warning' })) }
      })));
    return result !== undefined;
  }

  returnableItems(patientId: string): ReturnableItem[] {
    return this.state.data().returnables[patientId] ?? [];
  }

  async loadReturnables(patientId: string): Promise<void> {
    if (!patientId) return;
    await this.state.save(this.api.get<ReturnableItemDto[]>(`dispensing/patients/${patientId}/returnables`),
      'Could not load returnable medicines.', (items) => this.state.update((state) => ({
        ...state, returnables: { ...state.returnables, [patientId]: items }
      })));
  }

  async addDoctor(draft: DoctorRequest): Promise<Doctor | undefined> {
    const result = await this.state.save(this.api.post<DoctorDto>('dispensing/doctors', draft),
      'Could not add the prescriber.', (item) => this.state.update((state) => ({
        ...state, doctors: upsert(state.doctors, mapDoctor(item))
      })));
    return result && mapDoctor(result);
  }

  async updateDoctor(id: string, draft: DoctorRequest): Promise<Doctor | undefined> {
    const result = await this.state.save(this.api.put<DoctorDto>(`dispensing/doctors/${id}`, draft),
      'Could not update the prescriber.', (item) => this.state.update((state) => ({
        ...state, doctors: upsert(state.doctors, mapDoctor(item))
      })));
    return result && mapDoctor(result);
  }

  async archiveDoctor(id: string): Promise<boolean> {
    return !!await this.state.save(this.api.post<DoctorDto>(`dispensing/doctors/${id}/archive`),
      'Could not archive the prescriber.', () => this.state.update((state) => ({
        ...state, doctors: state.doctors.filter((doctor) => doctor.id !== id)
      })));
  }

  async archivePatient(id: string): Promise<boolean> {
    return !!await this.state.save(this.api.post<PatientDto>(`dispensing/patients/${id}/archive`),
      'Could not archive the patient.', () => this.state.update((state) => ({
        ...state, patients: state.patients.filter((patient) => patient.id !== id)
      })));
  }

  addPatient(draft: PatientDraft): Promise<Patient | undefined> {
    return this.savePatient(draft);
  }

  updatePatient(id: string, draft: PatientDraft): Promise<Patient | undefined> {
    return this.savePatient(draft, id);
  }

  private async savePatient(draft: PatientDraft, id?: string): Promise<Patient | undefined> {
    const split = (input: string) => input.split(/[,\n]/).map((value) => value.trim()).filter(Boolean);
    const request: PatientRequest = { ...draft, allergies: split(draft.allergies), conditions: split(draft.conditions) };
    const send = id
      ? this.api.put<PatientDto>(`dispensing/patients/${id}`, request)
      : this.api.post<PatientDto>('dispensing/patients', request);
    const result = await this.state.save(send, 'Could not save the patient.', (item) =>
      this.state.update((state) => ({ ...state, patients: upsert(state.patients, mapPatient(item)) })));
    return result && mapPatient(result);
  }

  uploadPrescription(file: File): Promise<StoredFileDto | undefined> {
    return this.state.save(this.api.upload<StoredFileDto>('files', file), 'Could not upload the prescription.');
  }

  downloadPrescription(id: string): Promise<void | undefined> {
    return this.state.save(this.api.download(`files/${id}/content`), 'Could not download the prescription.');
  }

  async addPrescription(draft: PrescriptionDraft): Promise<Prescription | undefined> {
    const result = await this.state.save(this.api.post<PrescriptionDto>('dispensing/prescriptions', prescriptionRequest(draft)),
      'Could not record the prescription.', (item) => this.updatePrescription(item));
    return result && mapPrescription(result);
  }

  async editPrescription(id: string, draft: PrescriptionDraft): Promise<Prescription | undefined> {
    const result = await this.state.save(
      this.api.put<PrescriptionDto>(`dispensing/prescriptions/${id}`, prescriptionRequest(draft)),
      'Could not update the prescription.', (item) => this.updatePrescription(item));
    return result && mapPrescription(result);
  }

  async verifyPrescription(id: string): Promise<Prescription | undefined> {
    const result = await this.state.save(this.api.post<PrescriptionDto>(`dispensing/prescriptions/${id}/verify`),
      'Could not verify the prescription.', (item) => this.updatePrescription(item));
    return result && mapPrescription(result);
  }

  async cancelPrescription(id: string): Promise<boolean> {
    return !!await this.state.save(this.api.post<PrescriptionDto>(`dispensing/prescriptions/${id}/cancel`),
      'Could not cancel the prescription.', (item) => this.updatePrescription(item));
  }

  async dispense(id: string): Promise<DispenseRecord | undefined> {
    const rx = this.prescriptionById(id);
    if (!rx) return undefined;
    const request: CreateDispenseRequest = {
      prescriptionId: id, branchId: rx.branchId ?? null, note: null,
      lines: rx.lines.filter((line) => this.outstandingQty(line) > 0)
        .map((line) => ({ medicineId: line.medicineId, quantity: this.outstandingQty(line), instruction: null }))
    };
    const result = await this.state.save(this.api.post<DispenseDto>('dispensing/dispenses', request),
      'Could not dispense the prescription.', async (item) => {
        this.state.update((state) => ({ ...state, dispenses: upsert(state.dispenses, mapDispense(item)) }));
        await Promise.all([this.load(), this.inventory.load()]);
      });
    return result && mapDispense(result);
  }

  async logReturn(draft: DispenseReturnDraft): Promise<DispenseReturn | undefined> {
    const request: CreateDispenseReturnRequest = {
      patientId: draft.patientId, medicineId: draft.medicineId, batchId: draft.batchId,
      quantity: draft.qty, reason: draft.reason, disposition: draft.disposition,
      refundMethod: draft.refundMethod, note: draft.note
    };
    const result = await this.state.save(this.api.post<DispenseReturnDto>('dispensing/returns', request),
      'Could not record the return.', async (item) => {
        this.state.update((state) => ({
          ...state, returns: upsert(state.returns, mapDispenseReturn(item)),
          returnables: { ...state.returnables, [draft.patientId]: [] }
        }));
        await Promise.all([this.load(), this.inventory.load()]);
      });
    return result && mapDispenseReturn(result);
  }

  private updatePrescription(item: PrescriptionDto): void {
    const prescription = mapPrescription(item);
    this.state.update((state) => ({ ...state, prescriptions: upsert(state.prescriptions, prescription) }));
  }

  disposeLabel(disposition: ReturnDisposition): string {
    if (disposition === 'Restock') return 'Returned to stock';
    return disposition === 'Quarantine' ? 'Quarantined' : 'Destroyed';
  }

  dispositionVariant(disposition: ReturnDisposition): 'success' | 'warning' | 'danger' {
    if (disposition === 'Restock') return 'success';
    return disposition === 'Quarantine' ? 'warning' : 'danger';
  }
}

function mapDoctor(dto: DoctorDto): Doctor {
  return { ...dto, license: dto.licence };
}

function mapPatient(dto: PatientDto): Patient {
  return { ...dto, sex: dto.sex as Patient['sex'] };
}

function mapPrescription(dto: PrescriptionDto): Prescription {
  return { ...dto, status: dto.status as PrescriptionStatus, lines: dto.lines.map((line) => ({ ...line, qty: line.quantity })) };
}

function mapDispense(dto: DispenseDto): DispenseRecord {
  return { ...dto, lines: dto.lines.map((line) => ({ ...line, qty: line.quantity })) };
}

function mapControlled(dto: ControlledEntryDto): ControlledEntry {
  return { ...dto, qty: dto.quantity, schedule: dto.schedule as ControlledSchedule, direction: dto.direction as ControlledEntry['direction'] };
}

function mapDispenseReturn(dto: DispenseReturnDto): DispenseReturn {
  return {
    ...dto, qty: dto.quantity, loggedBy: dto.loggedByName,
    reason: dto.reason as DispenseReturnReason, disposition: dto.disposition as ReturnDisposition, refundMethod: dto.refundMethod as RefundMethod
  };
}

function prescriptionRequest(draft: PrescriptionDraft): CreatePrescriptionRequest {
  return {
    patientId: draft.patientId, doctorId: draft.doctorId, issuedAt: draft.issuedAt,
    uploadedFile: draft.uploadedFile || null, attachmentId: draft.attachmentId ?? null,
    note: draft.note, lines: draft.lines.map(({ medicineId, qty, instruction }) => ({ medicineId, quantity: qty, instruction }))
  };
}
