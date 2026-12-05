import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatCardComponent } from '../../shared/components/stat-card/stat-card';
import { BadgeComponent } from '../../shared/components/badge/badge';
import { BillingStore } from '../../core/billing';
import { DispensingStore } from '../../core/dispensing';
import { InventoryStore, formatMoney, formatPrice } from '../../core/inventory';
import { MoneyTotals, ReportsStore } from '../../core/reports';
import { SettingsStore } from '../../core/settings';
import { RevenueChartComponent } from './revenue-chart/revenue-chart';
import {
  buildChartModel,
  ChartModel,
  emptyChartModel,
  niceAxisMax
} from './revenue-chart/chart-model';

type DashboardRange = 'today' | '6d' | '7d' | '30d' | '90d' | '12m' | 'custom';

interface DashboardStat {
  label: string;
  value: string;
  change: string;
  tone: 'up' | 'warning' | 'danger' | 'muted';
}

interface RecentInvoice {
  id: string;
  number: string;
  customer: string;
  items: string;
  amount: string;
  status: string;
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}

const MS_DAY = 86_400_000;

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [StatCardComponent, BadgeComponent, RouterLink, RevenueChartComponent],
  templateUrl: './home.html',
  styleUrl: './home.scss'
})
export class HomeComponent {
  private readonly settings = inject(SettingsStore);
  private readonly billing = inject(BillingStore);
  private readonly dispensing = inject(DispensingStore);
  private readonly inventory = inject(InventoryStore);
  private readonly reports = inject(ReportsStore);

  readonly user = this.settings.profile;

  readonly stats = computed<DashboardStat[]>(() => {
    const current = this.reports.totals(this.reports.salesWithin(30));
    const prior = this.totalsBetween(30, 60);
    const delta = prior.revenue > 0
      ? ((current.revenue - prior.revenue) / prior.revenue) * 100
      : null;
    const revenueChange = delta === null
      ? 'No sales in the prior 30 days'
      : `${delta >= 0 ? '↑' : '↓'} ${Math.abs(delta).toFixed(1)}% vs previous 30 days`;

    const awaiting = this.dispensing.awaitingCount();
    const partial = this.dispensing.partialCount();
    const lowStock = this.inventory.reorderRows().length;
    const outOfStock = this.inventory.outOfStockCount();
    const expiring = this.inventory.criticalBatches().filter((batch) => batch.qty > 0).length;
    const openClaims = this.billing
      .claims()
      .filter((claim) => claim.status !== 'Paid' && claim.status !== 'Rejected').length;

    return [
      {
        label: 'Revenue · 30 days',
        value: formatMoney(current.revenue),
        change: revenueChange,
        tone: delta === null ? 'muted' : delta >= 0 ? 'up' : 'danger'
      },
      {
        label: 'Prescriptions waiting',
        value: `${awaiting}`,
        change: partial > 0 ? `${partial} partially dispensed` : 'All ready to dispense',
        tone: partial > 0 ? 'warning' : 'muted'
      },
      {
        label: 'Low-stock medicines',
        value: `${lowStock}`,
        change: `${outOfStock} out of stock · ${expiring} expiring in 30 days`,
        tone: outOfStock > 0 ? 'danger' : lowStock > 0 ? 'warning' : 'muted'
      },
      {
        label: 'Insurance receivable',
        value: formatMoney(this.billing.insuranceReceivable()),
        change: `${openClaims} claims awaiting settlement`,
        tone: this.billing.insuranceReceivable() > 0 ? 'warning' : 'muted'
      }
    ];
  });

  readonly recentInvoices = computed<RecentInvoice[]>(() =>
    [...this.billing.invoices()]
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))
      .slice(0, 5)
      .map((invoice) => {
        const units = invoice.lines.reduce((total, line) => total + line.qty, 0);
        const status = this.billing.invoiceStatus(invoice);
        return {
          id: invoice.id,
          number: invoice.number,
          customer: invoice.customerName,
          items: `${invoice.lines.length} item${invoice.lines.length === 1 ? '' : 's'} · ${units} units`,
          amount: formatPrice(invoice.subtotal + invoice.tax),
          status,
          tone: this.billing.invoiceTone(status)
        };
      })
  );

  selectedRange: DashboardRange = '6d';
  customStart = '';
  customEnd = '';
  rangeError = '';

  readonly chart = signal<ChartModel>(emptyChartModel());

  readonly chartSummary = computed(() => {
    const { points } = this.chart();
    if (points.length === 0) return 'Revenue overview chart.';

    const total = points.reduce((sum, point) => sum + point.value, 0);
    const peak = points.reduce((best, point) => (point.value > best.value ? point : best));
    return `Revenue overview: ${formatPrice(total)} total across ${points.length} periods. Peak ${formatPrice(peak.value)} on ${peak.label}.`;
  });

  constructor() {
    void this.reports.load();
    this.applySeries('6d');
  }

  setRange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (
      value !== 'today' &&
      value !== '6d' &&
      value !== '7d' &&
      value !== '30d' &&
      value !== '90d' &&
      value !== '12m' &&
      value !== 'custom'
    ) {
      throw new Error(`Unsupported sales chart range: ${value}`);
    }

    this.selectedRange = value;
    this.rangeError = '';

    if (value !== 'custom') {
      this.applySeries(value);
    } else {
      this.updateCustomRange();
    }
  }

  setCustomStart(event: Event): void {
    this.customStart = (event.target as HTMLInputElement).value;
    this.updateCustomRange();
  }

  setCustomEnd(event: Event): void {
    this.customEnd = (event.target as HTMLInputElement).value;
    this.updateCustomRange();
  }

  private applySeries(range: Exclude<DashboardRange, 'custom'>): void {
    if (range === '12m') {
      this.showBuckets(this.monthBuckets());
    } else if (range === '6d' || range === '7d') {
      this.showBuckets(this.dayBuckets(range === '6d' ? 6 : 7));
    } else {
      this.showBuckets(this.rangeBuckets(range));
    }
  }

  private rangeBuckets(range: 'today' | '30d' | '90d'): ChartBucket[] {
    const today = startOfToday();

    if (range === 'today') {
      const labels = ['12 AM', '4 AM', '8 AM', '12 PM', '4 PM', '8 PM'];
      return this.bucketSeries(today, today + MS_DAY, labels.length, (_, index) => labels[index]);
    }

    const days = range === '30d' ? 30 : 90;
    const count = range === '30d' ? 10 : 13;
    return this.bucketSeries(today - (days - 1) * MS_DAY, today + MS_DAY, count, (date) =>
      shortDate(date)
    );
  }

  private dayBuckets(days: number): ChartBucket[] {
    const today = startOfToday();
    return Array.from({ length: days }, (_, index) => {
      const start = today - (days - 1 - index) * MS_DAY;
      return {
        start,
        end: start + MS_DAY,
        label: new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(new Date(start))
      };
    });
  }

  private monthBuckets(): ChartBucket[] {
    const now = new Date();
    return Array.from({ length: 12 }, (_, index) => {
      const start = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
      const end = new Date(now.getFullYear(), now.getMonth() - 10 + index, 1);
      return {
        start: start.getTime(),
        end: end.getTime(),
        label: new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(start)
      };
    });
  }

  private updateCustomRange(): void {
    if (!this.customStart || !this.customEnd) return;

    const start = new Date(`${this.customStart}T00:00:00`);
    const end = new Date(`${this.customEnd}T00:00:00`);
    if (end < start) {
      this.rangeError = 'End date must be on or after the start date.';
      return;
    }

    this.rangeError = '';
    const span = end.getTime() - start.getTime() + MS_DAY;
    const count = Math.min(12, Math.max(2, Math.ceil(span / MS_DAY)));
    this.showBuckets(
      this.bucketSeries(start.getTime(), start.getTime() + span, count, (date) => shortDate(date))
    );
  }

  private bucketSeries(
    start: number,
    end: number,
    count: number,
    label: (date: Date, index: number) => string
  ): ChartBucket[] {
    const width = (end - start) / count;
    return Array.from({ length: count }, (_, index) => ({
      start: start + index * width,
      end: start + (index + 1) * width,
      label: label(new Date(start + index * width), index)
    }));
  }

  private showBuckets(buckets: ChartBucket[]): void {
    const data = buckets.map((bucket) => {
      let total = 0;
      for (const line of this.reports.salesLedger()) {
        const at = Date.parse(line.at);
        if (at >= bucket.start && at < bucket.end) total += (line.lineTotal ?? line.qty * line.unitPrice);
      }
      return Math.round(total * 100) / 100;
    });

    this.chart.set(
      buildChartModel(
        buckets.map((bucket) => bucket.label),
        data,
        niceAxisMax(data)
      )
    );
  }

  private totalsBetween(startDaysAgo: number, endDaysAgo: number): MoneyTotals {
    const now = Date.now();
    const from = now - startDaysAgo * MS_DAY;
    const to = now - endDaysAgo * MS_DAY;
    return this.reports.totals(
      this.reports.salesLedger().filter((line) => {
        const at = Date.parse(line.at);
        return at >= from && at < to;
      })
    );
  }
}

interface ChartBucket {
  start: number;
  end: number;
  label: string;
}

function startOfToday(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function shortDate(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' }).format(date);
}
