import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { BadgeComponent, BadgeVariant } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { LucideDownload, LucidePill, LucideSearch } from '@lucide/angular';
import {
  BAND_HINT,
  BAND_LABEL,
  MOVEMENT_BANDS,
  MovementBand,
  MovementRow,
  REPORT_PERIODS,
  ReportPeriod,
  ReportRange,
  ReportsStore,
  SalesLine,
  isoDay,
  rangeForDates,
  rangeForDays
} from '../../../core/reports';
import {
  formatDate,
  formatMoney,
  formatPrice,
  formatStamp
} from '../../../core/inventory';

type MovementFilter = 'all' | MovementBand;
type MovementPeriod = ReportPeriod | 'custom';

const MS_DAY = 86_400_000;

@Component({
  selector: 'app-report-movement',
  standalone: true,
  imports: [
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideDownload,
    LucideSearch,
    LucidePill
  ],
  templateUrl: './movement.html',
  styleUrl: './movement.scss'
})
export class ReportMovementComponent {
  readonly store = inject(ReportsStore);

  readonly filter = signal<MovementFilter>('all');
  readonly query = signal('');
  readonly selectedId = signal<string | null>(null);

  readonly period = signal<MovementPeriod>(90);
  readonly customFrom = signal(isoDay(new Date(Date.now() - 29 * MS_DAY)));
  readonly customTo = signal(isoDay(new Date()));

  readonly periods = REPORT_PERIODS;
  readonly bands = MOVEMENT_BANDS;
  readonly bandLabel = BAND_LABEL;
  readonly bandHint = BAND_HINT;

  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;
  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;

  readonly range = computed<ReportRange | null>(() => {
    const period = this.period();
    return period === 'custom'
      ? rangeForDates(this.customFrom(), this.customTo())
      : rangeForDays(period);
  });

  readonly rangeError = computed(
    () => this.period() === 'custom' && this.range() === null
  );

  readonly windowLabel = computed(() => {
    if (this.period() === 'custom') {
      return `${formatDate(this.customFrom())} – ${formatDate(this.customTo())}`;
    }
    return this.periods.find((option) => option.days === this.period())?.label ?? '';
  });

  readonly counts = computed<Record<MovementFilter, number>>(() => {
    const counts: Record<MovementFilter, number> = {
      all: 0,
      fast: 0,
      steady: 0,
      slow: 0,
      dead: 0
    };
    const range = this.range();
    if (!range) return counts;

    for (const row of this.store.movement()) {
      counts.all += 1;
      counts[row.band] += 1;
    }
    return counts;
  });

  readonly rows = computed<MovementRow[]>(() => {
    const range = this.range();
    if (!range) return [];

    const filter = this.filter();
    const needle = this.query().trim().toLowerCase();

    return this.store.movement().filter((row) => {
      if (filter !== 'all' && row.band !== filter) return false;
      if (!needle) return true;
      const medicine = row.medicine;
      return [medicine.generic, medicine.brand, medicine.category, medicine.sku]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  });

  readonly maxUnits = computed(() => Math.max(1, ...this.rows().map((row) => row.units)));

  readonly capital = computed(() =>
    this.rows().reduce((total, row) => total + row.capital, 0)
  );

  readonly selected = computed<MovementRow | undefined>(() =>
    this.rows().find((row) => row.medicine.id === this.selectedId())
  );

  readonly selectedBatches = this.store.medicineBatches;

  readonly selectedSales = computed<SalesLine[]>(() =>
    this.selectedId() ? this.store.medicineSales() : []
  );

  constructor() {
    effect(() => {
      const range = this.range();
      if (range) untracked(() => void this.store.loadMovement(range));
    });
    effect(() => {
      const id = this.selectedId();
      const range = this.range();
      untracked(() => {
        void this.store.loadMedicineBatches(id);
        if (range && this.store.canViewFinancial()) void this.store.loadMedicineSales(id, range);
      });
    });
  }

  setFilter(value: MovementFilter): void {
    this.filter.set(value);
  }

  setPeriod(value: MovementPeriod): void {
    this.period.set(value);
  }

  setCustomFrom(value: string): void {
    this.customFrom.set(value);
  }

  setCustomTo(value: string): void {
    this.customTo.set(value);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  view(row: MovementRow): void {
    this.selectedId.set(row.medicine.id);
  }

  close(): void {
    this.selectedId.set(null);
  }

  get drawerSubtitle(): string {
    const row = this.selected();
    return row
      ? `${row.medicine.generic} · ${row.medicine.strength} ${row.medicine.form} · ${row.medicine.category}`
      : '';
  }

  meterWidth(row: MovementRow): number {
    if (row.units === 0) return 0;
    return Math.max(3, (row.units / this.maxUnits()) * 100);
  }

  coverLabel(row: MovementRow): string {
    return row.daysCover === null ? 'No sales' : `${Math.round(row.daysCover)} days`;
  }

  velocityLabel(row: MovementRow): string {
    return `${row.velocity.toFixed(2)}/day`;
  }

  bandTone(band: MovementBand): BadgeVariant {
    if (band === 'fast') return 'success';
    if (band === 'steady') return 'info';
    if (band === 'slow') return 'warning';
    return 'danger';
  }

  marginPerUnit(row: MovementRow): number {
    return row.medicine.unitPrice - row.medicine.costPrice;
  }

  marginPct(row: MovementRow): string {
    const price = row.medicine.unitPrice;
    if (price <= 0) return '—';
    return `${(((price - row.medicine.costPrice) / price) * 100).toFixed(1)}%`;
  }

  exportCsv(): void {
    const range = this.range();
    if (range) void this.store.export('movement', range);
  }

  saleAmount(row: SalesLine): number {
    return row.lineTotal;
  }
}
