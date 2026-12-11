import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { LucideDownload } from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import {
  BatchValue,
  ExpiryCategoryRow,
  REPORT_PERIODS,
  ReportPeriod,
  ReportsStore,
  rangeForDays
} from '../../../core/reports';
import {
  InventoryStore,
  daysUntil,
  expiryHint,
  formatDate,
  formatMoney,
  formatPrice,
  formatStamp
} from '../../../core/inventory';

@Component({
  selector: 'app-report-expiry',
  standalone: true,
  imports: [BadgeComponent, ButtonComponent, LucideDownload],
  templateUrl: './expiry.html',
  styleUrl: './expiry.scss'
})
export class ReportExpiryComponent {
  readonly store = inject(ReportsStore);
  readonly inventory = inject(InventoryStore);

  readonly period = signal<ReportPeriod>(90);
  readonly periods = REPORT_PERIODS;
  readonly disposeTarget = signal<string | null>(null);
  readonly disposeNotice = signal('');

  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;
  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;
  readonly expiryHint = expiryHint;
  readonly daysUntil = daysUntil;

  readonly range = computed(() => rangeForDays(this.period()));

  readonly writeOffs = computed(() => this.store.expiry()?.writeOffs ?? []);

  readonly categories = computed<ExpiryCategoryRow[]>(() => this.store.expiry()?.byCategory ?? []);

  readonly shelfRisk = computed<BatchValue[]>(() => {
    const report = this.store.expiry();
    return report
      ? [...report.expiredBatches, ...report.atRiskBatches].sort((a, b) =>
          a.batch.expiry.localeCompare(b.batch.expiry)
        )
      : [];
  });

  constructor() {
    effect(() => {
      const range = this.range();
      untracked(() => void this.store.loadExpiry(range));
    });
  }

  readonly totalWriteOff = computed(() =>
    this.writeOffs().reduce((total, row) => total + row.value, 0)
  );

  readonly totalRisk = computed(() =>
    this.shelfRisk().reduce((total, row) => total + row.value, 0)
  );

  readonly maxExposure = computed(() =>
    Math.max(1, ...this.categories().map((row) => row.writeOffValue + row.atRiskValue))
  );

  setPeriod(days: ReportPeriod): void {
    this.period.set(days);
  }

  periodLabel(): string {
    return this.periods.find((option) => option.days === this.period())?.label ?? '';
  }

  exposureWidth(row: ExpiryCategoryRow): number {
    return Math.max(3, ((row.writeOffValue + row.atRiskValue) / this.maxExposure()) * 100);
  }

  batchState(row: BatchValue): 'Expired' | 'Expiring' {
    return daysUntil(row.batch.expiry) < 0 ? 'Expired' : 'Expiring';
  }

  shelfTone(row: BatchValue): 'danger' | 'warning' | 'info' {
    if (daysUntil(row.batch.expiry) < 0) return 'danger';
    return row.batch.quarantined ? 'info' : 'warning';
  }

  isExpired(row: BatchValue): boolean {
    return daysUntil(row.batch.expiry) < 0;
  }

  requestDispose(batchId: string): void {
    this.disposeTarget.set(batchId);
    this.disposeNotice.set('');
  }

  cancelDispose(): void {
    this.disposeTarget.set(null);
  }

  async confirmDispose(row: BatchValue): Promise<void> {
    if (this.disposeTarget() !== row.batch.id) return;
    const qty = row.batch.qty;
    const label = `${row.medicineName || 'Batch'} ${row.batch.batchNo}`;
    const adjustment = await this.inventory.logAdjustment({
      medicineId: row.batch.medicineId,
      batchId: row.batch.id,
      reason: 'Expired',
      qty,
      note: `Expired batch ${row.batch.batchNo} disposed from ${row.batch.location}.`
    });
    this.disposeTarget.set(null);
    if (adjustment) await this.store.loadExpiry(this.range());
    this.disposeNotice.set(
      adjustment
        ? `${qty} units of ${label} written off — expiry disposal recorded.`
        : `Could not dispose ${label}; the batch has no remaining stock.`
    );
  }

  exportCsv(): void {
    void this.store.export('expiry', this.range());
  }
}
