import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { LucideDownload, LucideSearch, LucideShieldAlert } from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  ControlledRow,
  ControlledSummary,
  REPORT_PERIODS,
  ReportPeriod,
  ReportRange,
  ReportsStore,
  rangeForDays
} from '../../../core/reports';
import { formatDate, formatStamp } from '../../../core/inventory';

type AuditPeriod = ReportPeriod | 'all';

type ScheduleFilter = 'all' | 'Schedule II' | 'Schedule IV';

interface PeriodOption {
  value: AuditPeriod;
  label: string;
}

@Component({
  selector: 'app-report-controlled',
  standalone: true,
  imports: [
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideDownload,
    LucideSearch,
    LucideShieldAlert
  ],
  templateUrl: './controlled.html',
  styleUrl: './controlled.scss'
})
export class ReportControlledComponent {
  readonly store = inject(ReportsStore);

  readonly period = signal<AuditPeriod>('all');
  readonly schedule = signal<ScheduleFilter>('all');
  readonly query = signal('');
  readonly selectedId = signal<string | null>(null);

  readonly periodOptions: PeriodOption[] = [
    { value: 'all', label: 'All' },
    ...REPORT_PERIODS.map((option) => ({ value: option.days as AuditPeriod, label: option.label }))
  ];

  readonly scheduleFilters: ScheduleFilter[] = [
    'Schedule II',
    'Schedule IV'
  ];

  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;

  readonly counts = computed<Record<ScheduleFilter, number>>(() => {
    const counts: Record<ScheduleFilter, number> = {
      all: 0,
      'Schedule II': 0,
      'Schedule IV': 0
    };
    for (const row of this.allRows()) {
      counts.all += 1;
      counts[row.schedule] += 1;
    }
    return counts;
  });

  readonly range = computed<ReportRange | null>(() => {
    const period = this.period();
    return period === 'all' ? null : rangeForDays(period);
  });

  readonly allRows = computed<ControlledRow[]>(() => this.store.controlled()?.rows ?? []);

  readonly summary = computed<ControlledSummary>(
    () =>
      this.store.controlled()?.summary ?? {
        entries: 0,
        dispensedUnits: 0,
        returnedUnits: 0,
        scheduleTwo: 0
      }
  );

  constructor() {
    effect(() => {
      const range = this.range();
      untracked(() => void this.store.loadControlled(range));
    });
  }

  readonly rows = computed<ControlledRow[]>(() => {
    const schedule = this.schedule();
    const needle = this.query().trim().toLowerCase();

    return this.allRows().filter((row) => {
      if (schedule !== 'all' && row.schedule !== schedule) return false;
      if (!needle) return true;
      return [
        row.medicine?.brand ?? '',
        row.medicine?.generic ?? '',
        row.patient?.name ?? '',
        row.doctorName,
        row.pharmacist,
        row.prescriptionNumber
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  });

  readonly selected = computed<ControlledRow | undefined>(() =>
    this.rows().find((row) => row.id === this.selectedId())
  );

  setPeriod(value: AuditPeriod): void {
    this.period.set(value);
  }

  setSchedule(value: ScheduleFilter): void {
    this.schedule.set(value);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  view(row: ControlledRow): void {
    this.selectedId.set(row.id);
  }

  close(): void {
    this.selectedId.set(null);
  }

  timeOf(iso: string): string {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  }

  scheduleTone(schedule: 'Schedule II' | 'Schedule IV'): 'danger' | 'info' {
    return schedule === 'Schedule II' ? 'danger' : 'info';
  }

  directionTone(direction: 'Dispensed' | 'Returned'): 'info' | 'warning' {
    return direction === 'Dispensed' ? 'info' : 'warning';
  }

  exportCsv(): void {
    void this.store.export('controlled', this.range());
  }
}
