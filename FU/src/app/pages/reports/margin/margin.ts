import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { LucideChartNoAxesColumnIncreasing, LucideDownload } from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  CategoryMarginRow,
  MedicineMarginRow,
  MoneyTotals,
  REPORT_PERIODS,
  ReportPeriod,
  ReportsStore,
  SegmentMarginRow,
  rangeForDays
} from '../../../core/reports';
import { formatMoney, formatPrice } from '../../../core/inventory';

const EMPTY_TOTALS: MoneyTotals = { revenue: 0, cost: 0, margin: 0, units: 0, marginPct: 0 };

@Component({
  selector: 'app-report-margin',
  standalone: true,
  imports: [
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideChartNoAxesColumnIncreasing,
    LucideDownload
  ],
  templateUrl: './margin.html',
  styleUrl: './margin.scss'
})
export class ReportMarginComponent {
  readonly store = inject(ReportsStore);

  readonly period = signal<ReportPeriod>(90);
  readonly periods = REPORT_PERIODS;
  readonly selectedCategory = signal<string | null>(null);

  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;

  readonly range = computed(() => rangeForDays(this.period()));

  readonly rows = computed<CategoryMarginRow[]>(() => this.store.margins()?.categories ?? []);

  readonly segments = computed<SegmentMarginRow[]>(() => this.store.margins()?.segments ?? []);

  readonly totals = computed<MoneyTotals>(() => this.store.margins()?.totals ?? EMPTY_TOTALS);

  readonly categoryRows = computed<MedicineMarginRow[]>(() =>
    this.selectedCategory() ? this.store.categoryMargins() : []
  );

  readonly categoryTotals = computed<MoneyTotals>(() => {
    const category = this.selectedCategory();
    return this.rows().find((row) => row.category === category) ?? EMPTY_TOTALS;
  });

  constructor() {
    effect(() => {
      const range = this.range();
      untracked(() => void this.store.loadMargins(range));
    });
    effect(() => {
      const category = this.selectedCategory();
      const range = this.range();
      if (category) untracked(() => void this.store.loadCategoryMargins(range, category));
    });
  }

  readonly maxMargin = computed(() =>
    Math.max(1, ...this.rows().map((row) => row.marginPct))
  );

  setPeriod(days: ReportPeriod): void {
    this.period.set(days);
    this.selectedCategory.set(null);
  }

  periodLabel(): string {
    return this.periods.find((option) => option.days === this.period())?.label ?? '';
  }

  view(row: CategoryMarginRow): void {
    this.selectedCategory.set(row.category);
  }

  close(): void {
    this.selectedCategory.set(null);
  }

  get drawerSubtitle(): string {
    if (!this.selectedCategory()) return '';
    return `${this.categoryRows().length} medicines · ${this.periodLabel()} · ${this.categoryTotals().marginPct.toFixed(1)}% margin`;
  }

  marginWidth(pct: number): number {
    return Math.max(2, Math.min(100, (pct / Math.max(50, this.maxMargin())) * 100));
  }

  segmentTone(segment: SegmentMarginRow): 'success' | 'info' {
    return segment.marginPct >= 20 ? 'success' : 'info';
  }

  exportCsv(): void {
    void this.store.export('margins', this.range());
  }
}
