import { Component, computed, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { RouterLink } from '@angular/router';
import {
  LucideAlertTriangle,
  LucideChevronRight,
  LucideSearch,
  LucideShieldAlert,
  LucideShieldCheck
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  ControlledEntry,
  ControlledSchedule,
  DispensingStore
} from '../../../core/dispensing';
import { formatStamp } from '../../../core/inventory';

type ScheduleFilter = 'all' | ControlledSchedule;

@Component({
  selector: 'app-dispensing-register',
  standalone: true,
  imports: [
    RouterLink,
    BadgeComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideChevronRight,
    LucideSearch,
    LucideShieldAlert,
    LucideShieldCheck
  ],
  templateUrl: './register.html',
  styleUrl: './register.scss'
})
export class DispensingRegisterComponent {
  readonly query = signal('');
  readonly scheduleFilter = signal<ScheduleFilter>('all');
  readonly selected = signal<ControlledEntry | null>(null);

  readonly formatStamp = formatStamp;
  readonly schedules: ControlledSchedule[] = ['Schedule II', 'Schedule IV'];

  readonly counts = computed(() => ({
    all: this.store.controlledEntries().length,
    'Schedule II': this.store
      .controlledEntries()
      .filter((entry) => entry.schedule === 'Schedule II').length,
    'Schedule IV': this.store
      .controlledEntries()
      .filter((entry) => entry.schedule === 'Schedule IV').length
  }));

  readonly rows = computed<ControlledEntry[]>(() => {
    const filter = this.scheduleFilter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .controlledEntries()
      .filter((entry) => {
        if (filter !== 'all' && entry.schedule !== filter) return false;
        if (!query) return true;
        const medicine = this.store.inventory.medicineById(entry.medicineId);
        const patient = this.store.patientById(entry.patientId);
        const doctor = this.store.doctorById(entry.doctorId);
        return [
          medicine?.brand ?? '',
          medicine?.generic ?? '',
          medicine?.strength ?? '',
          entry.schedule,
          entry.direction,
          patient?.name ?? '',
          patient?.code ?? '',
          doctor?.name ?? '',
          doctor?.license ?? '',
          entry.pharmacist,
          entry.prescriptionNumber,
          entry.note
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
  });

  constructor(
    public store: DispensingStore,
    private readonly route: ActivatedRoute
  ) {
    const entryId = this.route.snapshot.queryParamMap.get('entry');
    if (entryId) {
      const entry = this.store.controlledEntries().find((item) => item.id === entryId);
      if (entry) this.selected.set(entry);
    }
  }

  medicineName(entry: ControlledEntry): string {
    const medicine = this.store.inventory.medicineById(entry.medicineId);
    return medicine ? `${medicine.brand} · ${medicine.strength}` : 'Unknown medicine';
  }

  patientName(entry: ControlledEntry): string {
    return this.store.patientById(entry.patientId)?.name ?? 'Unknown patient';
  }

  patientCode(entry: ControlledEntry): string {
    return this.store.patientById(entry.patientId)?.code ?? '—';
  }

  doctorName(entry: ControlledEntry): string {
    return this.store.doctorById(entry.doctorId)?.name ?? 'Not recorded';
  }

  timeLabel(value: string): string {
    return new Date(value).toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  setScheduleFilter(filter: ScheduleFilter): void {
    this.scheduleFilter.set(filter);
  }

  view(entry: ControlledEntry): void {
    this.selected.set(entry);
  }

  close(): void {
    this.selected.set(null);
  }
}
