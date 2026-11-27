import { Component, computed, inject, signal } from '@angular/core';
import { BadgeComponent, BadgeVariant } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { LucideDownload, LucidePill, LucideSearch } from '@lucide/angular';
import { downloadCsv } from '../../../core/csv';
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

function isoDay(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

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

    for (const row of this.store.movementIn(range)) {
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

    return this.store.movementIn(range).filter((row) => {
      if (filter !== 'all' && row.band !== filter) return false;
      if (!needle) return true;
      const medicine = row.medicine;
      return [
        medicine.generic,
        medicine.brand,
        medicine.category,
        medicine.supplier,
        medicine.sku
      ]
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

  readonly selectedBatches = computed(() => {
    const row = this.selected();
    return row ? this.store.inventory.batchesFor(row.medicine.id) : [];
  });

  readonly selectedSales = computed<SalesLine[]>(() => {
    const row = this.selected();
    const range = this.range();
    return row && range ? this.store.salesForIn(row.medicine.id, range).slice(0, 8) : [];
  });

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
    const suffix =
      this.period() === 'custom'
        ? `${this.customFrom()}-to-${this.customTo()}`
        : `${this.period()}d`;

    downloadCsv(
      `stock-movement-${suffix}.csv`,
      [
        'Medicine',
        'Generic',
        'SKU',
        'Category',
        'Schedule',
        'Supplier',
        'Units sold',
        'Velocity / day',
        'Days cover',
        'On hand',
        'Capital tied',
        'Band'
      ],
      this.rows().map((row) => [
        row.medicine.brand,
        row.medicine.generic,
        row.medicine.sku,
        row.medicine.category,
        row.medicine.schedule,
        row.medicine.supplier,
        row.units,
        row.velocity.toFixed(2),
        row.daysCover === null ? '' : Math.round(row.daysCover),
        row.medicine.onHand,
        row.capital.toFixed(2),
        this.bandLabel[row.band]
      ])
    );
  }

  saleAmount(row: SalesLine): number {
    return row.qty * row.unitPrice;
  }
}
