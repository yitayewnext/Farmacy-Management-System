import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { RouterLink } from '@angular/router';
import {
  LucideCheck,
  LucideChevronRight,
  LucideClipboardPlus,
  LucideHistory,
  LucideSearch,
  LucideUserPlus,
  LucideUsers
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  DispenseRecord,
  DispensingStore,
  Patient,
  PatientDraft
} from '../../../core/dispensing';
import { formatDate, formatMoney, formatPrice, formatStamp } from '../../../core/inventory';

@Component({
  selector: 'app-dispensing-patients',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideCheck,
    LucideChevronRight,
    LucideClipboardPlus,
    LucideHistory,
    LucideSearch,
    LucideUserPlus,
    LucideUsers
  ],
  templateUrl: './patients.html',
  styleUrl: './patients.scss'
})
export class DispensingPatientsComponent {
  readonly query = signal('');
  readonly selected = signal<Patient | null>(null);
  readonly notice = signal<string | null>(null);

  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;
  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;

  newOpen = false;
  newSubmitted = false;
  editingId: string | null = null;
  draft: PatientDraft = this.emptyDraft();

  get editing(): boolean {
    return !!this.editingId;
  }

  readonly rows = computed<Patient[]>(() => {
    const query = this.query().trim().toLowerCase();
    const patients = [...this.store.patients()].sort((a, b) => a.name.localeCompare(b.name));
    if (!query) return patients;
    return patients.filter((patient) =>
      [
        patient.name,
        patient.code,
        patient.phone,
        patient.allergies.join(' '),
        patient.conditions.join(' ')
      ]
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  });

  constructor(
    public store: DispensingStore,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {
    this.route.queryParamMap.subscribe((params) => {
      const patientId = params.get('patient');
      const patient = patientId ? this.store.patientById(patientId) : undefined;
      if (patient) this.selected.set(patient);
    });
    if (this.route.snapshot.queryParamMap.get('new') === '1') this.newOpen = true;
  }

  activeCount(patient: Patient): number {
    return this.store.activeForPatient(patient.id).length;
  }

  lastDispensed(patient: Patient): string {
    const date = this.store.lastDispensedAt(patient.id);
    return date ? formatStamp(date) : 'No dispensing yet';
  }

  totalSpent(patient: Patient): number {
    return this.store
      .dispensesForPatient(patient.id)
      .reduce((sum, record) => sum + record.total, 0);
  }

  historyFor(patient: Patient): DispenseRecord[] {
    return this.store.dispensesForPatient(patient.id);
  }

  activePrescriptions(patient: Patient) {
    return this.store.activeForPatient(patient.id);
  }

  historySummary(record: DispenseRecord): string {
    return record.lines
      .map((line) => {
        const medicine = this.store.inventory.medicineById(line.medicineId);
        return `${medicine?.brand ?? 'Medicine'} ×${line.qty}`;
      })
      .join(' · ');
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  view(patient: Patient): void {
    this.selected.set(patient);
  }

  close(): void {
    this.selected.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  openNew(): void {
    this.editingId = null;
    this.draft = this.emptyDraft();
    this.newSubmitted = false;
    this.newOpen = true;
  }

  openEdit(patient: Patient): void {
    this.editingId = patient.id;
    this.draft = {
      name: patient.name,
      age: patient.age,
      sex: patient.sex,
      phone: patient.phone,
      allergies: patient.allergies.join(', '),
      conditions: patient.conditions.join(', '),
      notes: patient.notes
    };
    this.newSubmitted = false;
    this.selected.set(null);
    this.newOpen = true;
  }

  closeNew(): void {
    this.newOpen = false;
    this.editingId = null;
    this.newSubmitted = false;
  }

  savePatient(): void {
    if (!this.draft.name.trim() || !this.draft.phone.trim() || this.draft.age <= 0) {
      this.newSubmitted = true;
      return;
    }

    const editingId = this.editingId;
    const patient = editingId
      ? this.store.updatePatient(editingId, this.draft)
      : this.store.addPatient(this.draft);
    if (!patient) {
      this.newSubmitted = true;
      return;
    }

    this.newOpen = false;
    this.newSubmitted = false;
    this.editingId = null;
    this.draft = this.emptyDraft();
    this.selected.set(patient);
    this.notice.set(
      editingId
        ? `${patient.name} updated — ${patient.code} keeps its prescriptions and dispensing history.`
        : `${patient.name} registered as ${patient.code}. Allergies and conditions are checked on every new prescription.`
    );
  }

  startPrescription(patient: Patient): void {
    this.close();
    this.router.navigate(['/dispensing/prescriptions'], {
      queryParams: { new: 1, patient: patient.id }
    });
  }

  private emptyDraft(): PatientDraft {
    return {
      name: '',
      age: 30,
      sex: 'Female',
      phone: '',
      allergies: '',
      conditions: '',
      notes: ''
    };
  }
}
