import { Component, computed, inject, signal } from '@angular/core';
import { LucideChartNoAxesColumnIncreasing, LucideDownload } from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { downloadCsv } from '../../../core/csv';
import {
  CategoryMarginRow,
  MedicineMarginRow,
  MoneyTotals,
  REPORT_PERIODS,
  ReportPeriod,
  ReportsStore,
  SegmentMarginRow
} from '../../../core/reports';
import { formatMoney, formatPrice } from '../../../core/inventory';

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

  readonly rows = computed(() => this.store.marginByCategory(this.period()));

  readonly segments = computed(() => this.store.marginSegments(this.period()));

  readonly totals = computed(() => this.store.totals(this.store.salesWithin(this.period())));

  readonly categoryRows = computed<MedicineMarginRow[]>(() => {
    const category = this.selectedCategory();
    return category ? this.store.marginsFor(category, this.period()) : [];
  });

  readonly categoryTotals = computed<MoneyTotals>(() => {
    const category = this.selectedCategory();
    if (!category) return { revenue: 0, cost: 0, margin: 0, units: 0, marginPct: 0 };
    return this.store.totals(
      this.store
        .salesWithin(this.period())
        .filter(
          (line) =>
            this.store.inventory.medicineById(line.medicineId)?.category === category
        )
    );
  });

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
    downloadCsv(
      `margin-by-category-${this.period()}d.csv`,
      ['Category', 'Medicines sold', 'Units', 'Revenue', 'Cost', 'Gross margin', 'Margin %'],
      this.rows().map((row) => [
        row.category,
        row.medicines,
        row.units,
        row.revenue.toFixed(2),
        row.cost.toFixed(2),
        row.margin.toFixed(2),
        row.marginPct.toFixed(1)
      ])
    );
  }
}
