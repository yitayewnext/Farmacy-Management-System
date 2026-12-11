import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatCardComponent } from '../../shared/components/stat-card/stat-card';
import { BadgeComponent } from '../../shared/components/badge/badge';
import { BillingStore, mapInvoice } from '../../core/billing';
import { formatMoney, formatPrice } from '../../core/inventory';
import type { DashboardSummaryDto } from '../../core/api/generated.models';
import {
  DailySales,
  ReportRange,
  ReportsStore,
  isoDay,
  rangeEndingDaysAgo,
  rangeForDates
} from '../../core/reports';
import { SettingsStore } from '../../core/settings';
import { AuthStore } from '../../core/auth';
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

interface ChartBucket {
  from: string;
  to: string;
  label: string;
}

/** The API returns one daily point per day for at most this many days. */
const MAX_CHART_DAYS = 366;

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
  private readonly reports = inject(ReportsStore);
  private readonly auth = inject(AuthStore);

  readonly user = this.settings.profile;
  readonly summary = signal<DashboardSummaryDto | null>(null);

  /** Only financial-report holders can read sales figures. */
  readonly showRevenue = computed(() => this.reports.canViewFinancial());
  readonly showInvoices = computed(
    () => this.reports.canViewFinancial() || this.auth.has('pos.sales')
  );

  readonly stats = computed<DashboardStat[]>(() => {
    const summary = this.summary();
    if (!summary) return [];

    const stats: DashboardStat[] = [];
    if (summary.revenue) {
      const current = summary.revenue.revenue;
      const prior = summary.previousRevenue?.revenue ?? 0;
      const delta = prior > 0 ? ((current - prior) / prior) * 100 : null;
      stats.push({
        label: 'Revenue · 30 days',
        value: formatMoney(current),
        change:
          delta === null
            ? 'No sales in the prior 30 days'
            : `${delta >= 0 ? '↑' : '↓'} ${Math.abs(delta).toFixed(1)}% vs previous 30 days`,
        tone: delta === null ? 'muted' : delta >= 0 ? 'up' : 'danger'
      });
    }

    const partial = summary.partialPrescriptions;
    stats.push(
      {
        label: 'Prescriptions waiting',
        value: `${summary.pendingPrescriptions}`,
        change: partial > 0 ? `${partial} partially dispensed` : 'All ready to dispense',
        tone: partial > 0 ? 'warning' : 'muted'
      },
      {
        label: 'Low-stock medicines',
        value: `${summary.lowStockCount}`,
        change: `${summary.outOfStockCount} out of stock · ${summary.expiringSoonCount} expiring soon`,
        tone:
          summary.outOfStockCount > 0 ? 'danger' : summary.lowStockCount > 0 ? 'warning' : 'muted'
      },
      {
        label: 'Insurance receivable',
        value: formatMoney(summary.insuranceReceivable),
        change: `${summary.openClaims} claims awaiting settlement`,
        tone: summary.insuranceReceivable > 0 ? 'warning' : 'muted'
      }
    );
    return stats;
  });

  readonly recentInvoices = computed<RecentInvoice[]>(() =>
    (this.summary()?.recentInvoices ?? []).map((dto) => {
      const invoice = mapInvoice(dto);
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
  private chartRequest = 0;

  readonly chartSummary = computed(() => {
    const { points } = this.chart();
    if (points.length === 0) return 'Revenue overview chart.';

    const total = points.reduce((sum, point) => sum + point.value, 0);
    const peak = points.reduce((best, point) => (point.value > best.value ? point : best));
    return `Revenue overview: ${formatPrice(total)} total across ${points.length} periods. Peak ${formatPrice(peak.value)} on ${peak.label}.`;
  });

  constructor() {
    void this.reports.dashboard().then((summary) => this.summary.set(summary));
    if (this.showRevenue()) this.applySeries('6d');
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
    switch (range) {
      case 'today':
        void this.showRange(rangeEndingDaysAgo(1), (days) => [
          { from: days[0], to: days[0], label: 'Today' }
        ]);
        return;
      case '6d':
      case '7d':
        void this.showRange(rangeEndingDaysAgo(range === '6d' ? 6 : 7), (days) =>
          days.map((day) => ({ from: day, to: day, label: weekday(day) }))
        );
        return;
      case '30d':
        void this.showRange(rangeEndingDaysAgo(30), (days) => spread(days, 10));
        return;
      case '90d':
        void this.showRange(rangeEndingDaysAgo(90), (days) => spread(days, 13));
        return;
      case '12m': {
        const now = new Date();
        const first = new Date(now.getFullYear(), now.getMonth() - 11, 1);
        const range12 = rangeForDates(isoDay(first), isoDay(now));
        if (range12) void this.showRange(range12, (days) => months(days));
        return;
      }
    }
  }

  private updateCustomRange(): void {
    if (!this.customStart || !this.customEnd) return;

    const range = rangeForDates(this.customStart, this.customEnd);
    if (!range) {
      this.rangeError = 'End date must be on or after the start date.';
      return;
    }
    if (range.days > MAX_CHART_DAYS) {
      this.rangeError = 'Choose a range of at most one year.';
      return;
    }

    this.rangeError = '';
    void this.showRange(range, (days) => spread(days, Math.min(12, Math.max(2, days.length))));
  }

  /** Loads daily sales for the window and sums them into the buckets the layout asks for. */
  private async showRange(
    range: ReportRange,
    layout: (days: string[]) => ChartBucket[]
  ): Promise<void> {
    const request = ++this.chartRequest;
    const summary = await this.reports.fetchSales(range);
    if (request !== this.chartRequest) return;

    const daily = summary?.daily ?? [];
    const days = daysOf(range);
    const buckets = layout(days);
    const data = buckets.map((bucket) =>
      Math.round(revenueBetween(daily, bucket.from, bucket.to) * 100) / 100
    );

    this.chart.set(
      buildChartModel(
        buckets.map((bucket) => bucket.label),
        data,
        niceAxisMax(data)
      )
    );
  }
}

function daysOf(range: ReportRange): string[] {
  if (!range.from || !range.to) return [];
  const start = localDate(range.from);
  return Array.from({ length: range.days }, (_, index) =>
    isoDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + index))
  );
}

function revenueBetween(daily: DailySales[], from: string, to: string): number {
  return daily
    .filter((point) => point.date >= from && point.date <= to)
    .reduce((total, point) => total + point.revenue, 0);
}

/** Splits consecutive days into `count` near-equal buckets labelled by their first day. */
function spread(days: string[], count: number): ChartBucket[] {
  if (days.length === 0) return [];
  const buckets = Math.min(count, days.length);
  return Array.from({ length: buckets }, (_, index) => {
    const first = Math.floor((index * days.length) / buckets);
    const last = Math.floor(((index + 1) * days.length) / buckets) - 1;
    return { from: days[first], to: days[last], label: shortDate(days[first]) };
  });
}

function months(days: string[]): ChartBucket[] {
  const buckets: ChartBucket[] = [];
  for (const day of days) {
    const month = day.slice(0, 7);
    const current = buckets[buckets.length - 1];
    if (current && current.from.slice(0, 7) === month) {
      current.to = day;
    } else {
      buckets.push({
        from: day,
        to: day,
        label: new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(localDate(day))
      });
    }
  }
  return buckets;
}

function localDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function weekday(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(localDate(iso));
}

function shortDate(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' }).format(
    localDate(iso)
  );
}
