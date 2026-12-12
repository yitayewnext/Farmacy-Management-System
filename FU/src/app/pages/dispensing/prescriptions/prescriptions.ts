import { focusRecord } from '../../../core/focus-record';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideClipboardCheck,
  LucideClipboardPlus,
  LucideFileScan,
  LucideFileText,
  LucideSearch,
  LucideShieldAlert,
  LucideUpload,
  LucideX
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { ScanInputComponent, type ScanResult } from '../../../shared/components/scan-input/scan-input';
import {
  InteractionWarning,
  Prescription,
  PrescriptionDraft,
  PrescriptionStatus,
  DispensingStore
} from '../../../core/dispensing';
import {
  formatDate,
  formatMoney,
  formatPrice,
  isoDaysFromNow,
  type Medicine
} from '../../../core/inventory';

type StatusFilter = 'all' | PrescriptionStatus;

@Component({
  selector: 'app-dispensing-prescriptions',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideCheck,
    LucideClipboardCheck,
    LucideClipboardPlus,
    LucideFileScan,
    LucideFileText,
    LucideSearch,
    LucideShieldAlert,
    LucideUpload,
    LucideX,
    ScanInputComponent
  ],
  templateUrl: './prescriptions.html',
  styleUrl: './prescriptions.scss'
})
export class DispensingPrescriptionsComponent {
  readonly query = signal('');
  readonly statusFilter = signal<StatusFilter>('all');
  readonly selected = signal<Prescription | null>(null);
  readonly dispenseTarget = signal<Prescription | null>(null);
  readonly notice = signal<string | null>(null);

  readonly today = isoDaysFromNow(0);
  readonly formatDate = formatDate;
  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;

  newOpen = false;
  newSubmitted = false;
  draft: PrescriptionDraft;
  dispenseSubmitted = false;

  uploadName = '';

  readonly counts = computed(() => ({
    all: this.store.prescriptions().length,
    pending: this.store.awaitingCount(),
    partial: this.store.partialCount(),
    dispensed: this.store.prescriptions().filter((rx) => rx.status === 'dispensed').length,
    cancelled: this.store.prescriptions().filter((rx) => rx.status === 'cancelled').length
  }));

  readonly rows = computed<Prescription[]>(() => {
    const filter = this.statusFilter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .prescriptions()
      .filter((rx) => {
        if (filter !== 'all' && rx.status !== filter) return false;
        if (!query) return true;
        const patient = this.store.patientById(rx.patientId);
        const doctor = this.store.doctorById(rx.doctorId);
        const medicines = rx.lines
          .map((line) => this.store.inventory.medicineById(line.medicineId))
          .map((medicine) => `${medicine?.brand ?? ''} ${medicine?.generic ?? ''}`)
          .join(' ');
        return [
          rx.number,
          patient?.name ?? '',
          patient?.code ?? '',
          doctor?.name ?? '',
          medicines,
          rx.uploadedFile ?? ''
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  });

  constructor(
    public store: DispensingStore,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {
    this.draft = this.emptyDraft();

    focusRecord(this.route, 'rx', this.store.prescriptions, (record) => this.view(record));

    const params = this.route.snapshot.queryParamMap;
    const dispenseId = params.get('dispense');
    if (dispenseId) {
      const rx = this.store.prescriptionById(dispenseId);
      if (rx) this.openDispense(rx);
    }
    if (params.get('new') === '1') {
      this.openLog(params.get('patient') ?? '');
    }
  }

  patientName(rx: Prescription): string {
    return this.store.patientById(rx.patientId)?.name ?? 'Unknown patient';
  }

  patientCode(rx: Prescription): string {
    return this.store.patientById(rx.patientId)?.code ?? '—';
  }

  doctorName(rx: Prescription): string {
    return this.store.doctorById(rx.doctorId)?.name ?? 'Unknown prescriber';
  }

  doctorClinic(rx: Prescription): string {
    return this.store.doctorById(rx.doctorId)?.clinic ?? '';
  }

  controlledCount(rx: Prescription): number {
    return rx.lines.filter((line) => this.store.isControlled(line.medicineId)).length;
  }

  sourceLabel(rx: Prescription): string {
    return rx.uploadedFile ? 'Scanned' : 'Paperless';
  }

  warningsFor(rx: Prescription): InteractionWarning[] {
    return this.store.warningsFor(rx.id);
  }

  get draftValid(): boolean {
    if (!this.draft.patientId || !this.draft.doctorId) return false;
    if (this.draft.lines.length === 0) return false;
    if (!this.draft.lines.every((line) => !!line.medicineId && line.qty > 0)) return false;
    const ids = this.draft.lines.map((line) => line.medicineId);
    return new Set(ids).size === ids.length;
  }

  get draftTotal(): number {
    return this.draft.lines.reduce(
      (sum, line) =>
        sum + line.qty * (this.store.inventory.medicineById(line.medicineId)?.unitPrice ?? 0),
      0
    );
  }

  get draftControlled(): number {
    return this.draft.lines.filter(
      (line) => line.medicineId && this.store.isControlled(line.medicineId)
    ).length;
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  setStatusFilter(filter: StatusFilter): void {
    this.statusFilter.set(filter);
  }

  view(rx: Prescription): void {
    this.selected.set(rx);
    void this.store.loadWarnings(rx.id);
  }

  close(): void {
    this.selected.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  showPrescriberForm = false;
  editingDoctorId: string | null = null;
  editingRxId: string | null = null;
  prescriber = { name: "", specialty: "", licence: "", clinic: "", phone: "" };

  startAddPrescriber(): void {
    this.editingDoctorId = null;
    this.prescriber = { name: "", specialty: "", licence: "", clinic: "", phone: "" };
    this.showPrescriberForm = !this.showPrescriberForm;
  }

  startEditPrescriber(): void {
    const doctor = this.store.doctorById(this.draft.doctorId);
    if (!doctor) return;
    this.editingDoctorId = doctor.id;
    this.prescriber = { name: doctor.name, specialty: doctor.specialty, licence: doctor.license, clinic: doctor.clinic, phone: doctor.phone };
    this.showPrescriberForm = true;
  }

  async archivePrescriber(): Promise<void> {
    const doctor = this.store.doctorById(this.draft.doctorId);
    if (!doctor) return;
    if (!(await this.store.archiveDoctor(doctor.id))) return;
    this.draft.doctorId = '';
    this.showPrescriberForm = false;
    this.notice.set(`${doctor.name} archived. Existing prescriptions keep the prescriber.`);
  }

  async savePrescriber(): Promise<void> {
    const doctor = this.editingDoctorId
      ? await this.store.updateDoctor(this.editingDoctorId, this.prescriber)
      : await this.store.addDoctor(this.prescriber);
    if (!doctor) return;
    this.draft.doctorId = doctor.id;
    this.showPrescriberForm = false;
    this.editingDoctorId = null;
    this.prescriber = { name: "", specialty: "", licence: "", clinic: "", phone: "" };
  }

  openEdit(rx: Prescription): void {
    this.draft = {
      patientId: rx.patientId, doctorId: rx.doctorId, issuedAt: rx.issuedAt.slice(0, 10),
      uploadedFile: rx.uploadedFile ?? '', attachmentId: rx.attachmentId ?? null, note: rx.note,
      lines: rx.lines.map((line) => ({ medicineId: line.medicineId, qty: line.qty, instruction: line.instruction }))
    };
    this.editingRxId = rx.id;
    this.newSubmitted = false;
    this.uploadName = rx.uploadedFile ?? '';
    this.uploadFile = undefined;
    this.selected.set(null);
    this.newOpen = true;
  }

  private uploadFile: File | undefined;
  safetyChecked = false;

  async verify(rx: Prescription): Promise<void> {
    const updated = await this.store.verifyPrescription(rx.id);
    if (updated) this.selected.set(updated);
  }

  openLog(patientId = ''): void {
    this.editingRxId = null;
    this.draft = this.emptyDraft();
    this.newSubmitted = false;
    this.uploadName = '';
    this.uploadFile = undefined;
    if (patientId) this.draft.patientId = patientId;
    this.newOpen = true;
  }

  closeLog(): void {
    this.newOpen = false;
    this.editingRxId = null;
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.uploadFile = file;
    this.draft.attachmentId = null;
    this.uploadName = file?.name ?? '';
    this.draft.uploadedFile = this.uploadName;
  }

  addLine(): void {
    this.draft.lines.push({ medicineId: '', qty: 1, instruction: '' });
  }

  readonly addScanned = (medicine: Medicine): ScanResult => {
    const name = medicine.brand || medicine.generic;
    if (this.draft.lines.some((line) => line.medicineId === medicine.id)) {
      return { ok: false, message: `${name} is already on this prescription. Change its quantity below.` };
    }
    const blank = this.draft.lines.find((line) => !line.medicineId);
    if (blank) blank.medicineId = medicine.id;
    else this.draft.lines.push({ medicineId: medicine.id, qty: 1, instruction: '' });
    return { ok: true, message: `${name} ${medicine.strength} added. Enter the prescribed quantity and dose.` };
  };

  /** Medicines whose pack was scanned while preparing this release. */
  readonly scanned = signal<ReadonlySet<string>>(new Set());

  readonly matchScanned = (medicine: Medicine): ScanResult => {
    const name = `${medicine.brand || medicine.generic} ${medicine.strength}`.trim();
    const due = this.dispenseTarget()?.lines.some(
      (line) => line.medicineId === medicine.id && this.store.outstandingQty(line) > 0
    );
    if (!due) {
      return { ok: false, message: `${name} is not due on this prescription. Do not release it.` };
    }
    this.scanned.update((ids) => new Set(ids).add(medicine.id));
    return { ok: true, message: `${name} matches the prescription.` };
  };

  removeLine(index: number): void {
    this.draft.lines.splice(index, 1);
  }

  async savePrescription(): Promise<void> {
    if (!this.draftValid) {
      this.newSubmitted = true;
      return;
    }

    if (this.uploadFile && !this.draft.attachmentId) {
      const attachment = await this.store.uploadPrescription(this.uploadFile);
      if (!attachment) return;
      this.draft.attachmentId = attachment.id;
    }
    const editingId = this.editingRxId;
    const prescription = editingId
      ? await this.store.editPrescription(editingId, this.draft)
      : await this.store.addPrescription(this.draft);
    if (!prescription) return;
    if (editingId) {
      this.newOpen = false;
      this.editingRxId = null;
      this.draft = this.emptyDraft();
      this.uploadName = '';
      this.notice.set(`${prescription.number} updated. It still needs pharmacist verification.`);
      return;
    }

    const patient = this.store.patientById(prescription.patientId);
    this.newOpen = false;
    this.newSubmitted = false;
    this.draft = this.emptyDraft();
    this.uploadName = '';
    this.notice.set(
      `${prescription.number} logged for ${patient?.name ?? 'patient'} — ${
        prescription.lines.length
      } medicine${prescription.lines.length === 1 ? '' : 's'}. Awaiting pharmacist review.`
    );
  }

  async openDispense(rx: Prescription): Promise<void> {
    this.dispenseSubmitted = false;
    this.safetyChecked = false;
    this.scanned.set(new Set());
    this.selected.set(null);
    this.dispenseTarget.set(rx);
    this.safetyChecked = await this.store.loadWarnings(rx.id);
  }

  closeDispense(): void {
    this.dispenseTarget.set(null);
  }

  dispenseWarnings(rx: Prescription): InteractionWarning[] {
    return this.store.warningsFor(rx.id);
  }

  allocationFor(line: { medicineId: string; qty: number; dispensedQty: number }) {
    return this.store.planAllocation(
      line.medicineId,
      Math.max(line.qty - line.dispensedQty, 0)
    );
  }

  shortagesFor(rx: Prescription) {
    return this.store.shortages(rx);
  }

  async confirmDispense(): Promise<void> {
    const rx = this.dispenseTarget();
    if (!rx || !this.safetyChecked) return;

    const controlled = this.controlledCount(rx);
    const record = await this.store.dispense(rx.id);
    if (!record) {
      this.dispenseSubmitted = true;
      return;
    }

    const units = record.lines.reduce((sum, line) => sum + line.qty, 0);
    const patient = this.store.patientById(record.patientId);
    this.dispenseTarget.set(null);
    this.dispenseSubmitted = false;
    this.notice.set(
      `${record.number} · invoice ${record.invoiceNumber ?? record.receiptNumber} · ${
        rx.number
      } dispensed for ${patient?.name ?? 'patient'} — ${units} unit${
        units === 1 ? '' : 's'
      } · ${formatMoney(record.total)} incl. ${formatMoney(record.tax)} VAT.${
        controlled > 0
          ? ` ${controlled} controlled line${controlled === 1 ? '' : 's'} written to the register.`
          : ''
      }`
    );
  }

  async cancelPrescription(rx: Prescription): Promise<void> {
    if (!(await this.store.cancelPrescription(rx.id))) return;
    const updated = this.store.prescriptionById(rx.id);
    if (updated) this.selected.set(updated);
    this.notice.set(`${rx.number} cancelled — no medicines were dispensed.`);
  }

  startReturn(rx: Prescription): void {
    this.close();
    this.router.navigate(['/dispensing/returns'], {
      queryParams: { new: 1, patient: rx.patientId }
    });
  }

  private emptyDraft(): PrescriptionDraft {
    return {
      patientId: '',
      doctorId: '',
      issuedAt: isoDaysFromNow(0),
      uploadedFile: '',
      note: '',
      lines: []
    };
  }
}
