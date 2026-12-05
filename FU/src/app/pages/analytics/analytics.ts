import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexFill,
  ApexGrid,
  ApexLegend,
  ApexPlotOptions,
  ApexStroke,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
  ChartComponent
} from 'ng-apexcharts';
import { StatCardComponent } from '../../shared/components/stat-card/stat-card';
import { InventoryStore, formatMoney, formatPrice } from '../../core/inventory';
import { ReportsStore, type SalesLine } from '../../core/reports';

type StatTone = 'up' | 'warning' | 'danger' | 'muted';

interface AnalyticsStat {
  label: string;
  value: string;
  change: string;
  tone: StatTone;
}

interface CategorySlice {
  label: string;
  revenue: number;
  percent: number;
  color: string;
}

interface TopMedicine {
  id: string;
  name: string;
  detail: string;
  units: number;
  revenue: string;
  growth: string;
  growthTone: 'up' | 'down' | 'muted';
}

const MS_DAY = 86_400_000;
const CATEGORY_COLORS = ['#f5a30a', '#ea8c00', '#fbbf24', '#fb923c', '#fdba74', '#d98a1e'];

@Component({
  selector: 'app-analytics',
  standalone: true,
  imports: [ChartComponent, StatCardComponent, RouterLink],
  templateUrl: './analytics.html',
  styleUrl: './analytics.scss'
})
export class AnalyticsComponent {
  private readonly reports = inject(ReportsStore);
  private readonly inventory = inject(InventoryStore);

  readonly stats = computed<AnalyticsStat[]>(() => {
    const current = this.reports.totals(this.reports.salesWithin(30));
    const prior = this.reports.totals(this.salesBetween(30, 60));
    const revenueDelta = prior.revenue > 0
      ? ((current.revenue - prior.revenue) / prior.revenue) * 100
      : null;
    const unitDelta = prior.units > 0
      ? ((current.units - prior.units) / prior.units) * 100
      : null;

    return [
      {
        label: 'Revenue · 30 days',
        value: formatMoney(current.revenue),
        change: this.changeLabel(revenueDelta),
        tone: revenueDelta === null ? 'muted' : revenueDelta >= 0 ? 'up' : 'danger'
      },
      {
        label: 'Gross margin · 30 days',
        value: formatMoney(current.margin),
        change: `${current.marginPct.toFixed(1)}% of revenue`,
        tone: 'up'
      },
      {
        label: 'Units sold · 30 days',
        value: `${current.units}`,
        change: this.changeLabel(unitDelta),
        tone: unitDelta === null ? 'muted' : unitDelta >= 0 ? 'up' : 'danger'
      }
    ];
  });

  readonly categoryRows = computed<CategorySlice[]>(() => {
    const rows = this.reports.marginByCategory(30);
    const total = rows.reduce((grand, row) => grand + row.revenue, 0);

    return rows.slice(0, 6).map((row, index) => ({
      label: row.category,
      revenue: row.revenue,
      percent: total > 0 ? Math.round((row.revenue / total) * 100) : 0,
      color: CATEGORY_COLORS[index % CATEGORY_COLORS.length]
    }));
  });

  readonly donutSeries = computed(() =>
    this.categoryRows().map((row) => Math.round(row.revenue))
  );
  readonly donutLabels = computed(() => this.categoryRows().map((row) => row.label));
  readonly donutColors = computed(() => this.categoryRows().map((row) => row.color));

  readonly topMedicines = computed<TopMedicine[]>(() => {
    const current = this.medicineTotals(this.reports.salesWithin(30));
    const prior = this.medicineTotals(this.salesBetween(30, 60));

    return [...current.entries()]
      .map(([id, totals]) => {
        const medicine = this.inventory.medicineById(id);
        const previousUnits = prior.get(id)?.units ?? 0;
        const growth = previousUnits > 0
          ? ((totals.units - previousUnits) / previousUnits) * 100
          : null;
        return {
          id,
          name: medicine ? `${medicine.brand} ${medicine.strength}` : 'Unknown medicine',
          detail: medicine?.generic ?? '',
          units: totals.units,
          revenueValue: totals.revenue,
          growth: growth === null
            ? 'New in period'
            : `${growth >= 0 ? '↑' : '↓'} ${Math.abs(growth).toFixed(0)}%`,
          growthTone: growth === null ? 'muted' as const : growth >= 0 ? 'up' as const : 'down' as const
        };
      })
      .sort((a, b) => b.revenueValue - a.revenueValue)
      .slice(0, 5)
      .map((row) => ({
        id: row.id,
        name: row.name,
        detail: row.detail,
        units: row.units,
        revenue: formatMoney(row.revenueValue),
        growth: row.growth,
        growthTone: row.growthTone
      }));
  });

  series: ApexAxisChartSeries = [{ name: 'Revenue', data: [] }];

  chart: ApexChart = {
    type: 'bar',
    height: 250,
    toolbar: { show: false },
    fontFamily: 'Inter, sans-serif'
  };

  plotOptions: ApexPlotOptions = {
    bar: {
      columnWidth: '38%',
      borderRadius: 4,
      distributed: true
    }
  };

  dataLabels: ApexDataLabels = { enabled: false };

  colors = ['#f5a30a', '#f5a30a', '#f5a30a', '#f5a30a', '#f5a30a', '#f5a30a', '#ea8c00'];

  grid: ApexGrid = {
    borderColor: '#f1f1f1',
    xaxis: { lines: { show: false } }
  };

  xaxis: ApexXAxis = {
    categories: [],
    labels: { style: { colors: '#3f3f3f', fontSize: '13px' } },
    axisBorder: { show: false },
    axisTicks: { show: false }
  };

  yaxis: ApexYAxis = {
    min: 0,
    max: 1000,
    tickAmount: 4,
    labels: {
      style: { colors: '#3f3f3f', fontSize: '12px' },
      formatter: (value) =>
        value >= 1000 ? `${Math.round(value / 1000)}k` : `${Math.round(value)}`
    }
  };

  tooltip: ApexTooltip = {
    theme: 'light',
    y: { formatter: (value: number) => formatPrice(value) }
  };

  donutChart: ApexChart = {
    type: 'donut',
    height: 190,
    fontFamily: 'Inter, sans-serif'
  };

  donutLegend: ApexLegend = { show: false };

  donutPlot: ApexPlotOptions = {
    pie: {
      donut: { size: '72%' },
      expandOnClick: false
    }
  };

  donutStroke: ApexStroke = { width: 0 };

  donutFill: ApexFill = { type: 'solid' };

  constructor() {
    void this.reports.load();
    const daily = this.lastSevenDays();
    this.series = [{ name: 'Revenue', data: daily.data }];
    this.xaxis = { ...this.xaxis, categories: daily.categories };
    this.yaxis = { ...this.yaxis, max: niceAxisMax(daily.data) };
  }

  private lastSevenDays(): { categories: string[]; data: number[] } {
    const today = startOfToday();
    const days = Array.from({ length: 7 }, (_, index) => {
      const start = today - (6 - index) * MS_DAY;
      let total = 0;
      for (const line of this.reports.salesLedger()) {
        const at = Date.parse(line.at);
        if (at >= start && at < start + MS_DAY) total += (line.lineTotal ?? line.qty * line.unitPrice);
      }
      return {
        label: new Intl.DateTimeFormat('en-GB', {
          weekday: 'short',
          day: '2-digit'
        }).format(new Date(start)),
        value: Math.round(total * 100) / 100
      };
    });

    return {
      categories: days.map((day) => day.label),
      data: days.map((day) => day.value)
    };
  }

  private salesBetween(startDaysAgo: number, endDaysAgo: number) {
    const now = Date.now();
    const from = now - startDaysAgo * MS_DAY;
    const to = now - endDaysAgo * MS_DAY;
    return this.reports.salesLedger().filter((line) => {
      const at = Date.parse(line.at);
      return at >= from && at < to;
    });
  }

  private medicineTotals(lines: SalesLine[]) {
    const totals = new Map<string, { units: number; revenue: number }>();
    for (const line of lines) {
      const bucket = totals.get(line.medicineId) ?? { units: 0, revenue: 0 };
      bucket.units += line.qty;
      bucket.revenue += (line.lineTotal ?? line.qty * line.unitPrice);
      totals.set(line.medicineId, bucket);
    }
    return totals;
  }

  private changeLabel(delta: number | null): string {
    if (delta === null) return 'No sales in the prior 30 days';
    return `${delta >= 0 ? '↑' : '↓'} ${Math.abs(delta).toFixed(1)}% vs previous 30 days`;
  }
}

function startOfToday(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function niceAxisMax(data: number[]): number {
  const peak = Math.max(...data, 0);
  if (peak <= 0) return 500;
  const magnitude = Math.pow(10, Math.floor(Math.log10(peak)));
  const step = magnitude / 2;
  return Math.ceil(peak / step) * step;
}
