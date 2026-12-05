import { Component, computed, inject, signal } from '@angular/core';
import { LucideDownload } from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { downloadCsv } from '../../../core/csv';
import {
  BatchValue,
  ExpiryCategoryRow,
  REPORT_PERIODS,
  ReportPeriod,
  ReportsStore
} from '../../../core/reports';
import {
  InventoryStore,
  daysUntil,
  expiryHint,
  expiryState,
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

  readonly writeOffs = computed(() => this.store.expiryWriteOffs(this.period()));

  readonly categories = computed<ExpiryCategoryRow[]>(() =>
    this.store.expiryByCategory(this.period())
  );

  readonly shelfRisk = computed<BatchValue[]>(() =>
    [...this.store.expiredBatches(), ...this.store.atRiskBatches()].sort((a, b) =>
      a.batch.expiry.localeCompare(b.batch.expiry)
    )
  );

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
    return expiryState(row.batch) === 'expired'
      ? 'danger'
      : expiryState(row.batch) === 'quarantined'
        ? 'info'
        : 'warning';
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
    const label = `${row.medicine?.brand ?? 'Batch'} ${row.batch.batchNo}`;
    const adjustment = await this.inventory.logAdjustment({
      medicineId: row.batch.medicineId,
      batchId: row.batch.id,
      reason: 'Expired',
      qty,
      note: `Expired batch ${row.batch.batchNo} disposed from ${row.batch.location}.`
    });
    this.disposeTarget.set(null);
    this.disposeNotice.set(
      adjustment
        ? `${qty} units of ${label} written off — expiry disposal recorded.`
        : `Could not dispose ${label}; the batch has no remaining stock.`
    );
  }

  exportCsv(): void {
    downloadCsv(
      `expiry-write-offs-${this.period()}d.csv`,
      [
        'Date',
        'Medicine',
        'Generic',
        'Category',
        'Batch',
        'Qty',
        'Cost value',
        'Unit cost',
        'Logged by',
        'Note'
      ],
      this.writeOffs().map((row) => [
        row.loggedAt,
        row.medicine?.brand ?? '',
        row.medicine?.generic ?? '',
        row.medicine?.category ?? '',
        row.batchNo,
        row.qty,
        row.value.toFixed(2),
        row.qty > 0 ? (row.value / row.qty).toFixed(2) : '',
        row.user,
        row.note
      ])
    );
  }
}
