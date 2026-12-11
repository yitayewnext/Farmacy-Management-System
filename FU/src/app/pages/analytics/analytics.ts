import { Component, computed, inject, signal } from '@angular/core';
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
import { formatMoney, formatPrice } from '../../core/inventory';
import {
  MedicineMarginRow,
  MoneyTotals,
  ReportsStore,
  rangeEndingDaysAgo
} from '../../core/reports';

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

  private readonly current = rangeEndingDaysAgo(30);
  private readonly prior = rangeEndingDaysAgo(30, 30);
  private readonly priorTotals = signal<MoneyTotals | null>(null);
  private readonly currentMedicines = signal<MedicineMarginRow[]>([]);
  private readonly priorMedicines = signal<MedicineMarginRow[]>([]);

  readonly stats = computed<AnalyticsStat[]>(() => {
    const current = this.reports.sales()?.totals ?? EMPTY_TOTALS;
    const prior = this.priorTotals() ?? EMPTY_TOTALS;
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
    const rows = this.reports.margins()?.categories ?? [];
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
    const prior = new Map(this.priorMedicines().map((row) => [row.medicine.id, row.units]));

    return this.currentMedicines()
      .map((totals) => {
        const medicine = totals.medicine;
        const id = medicine.id;
        const previousUnits = prior.get(id) ?? 0;
        const growth = previousUnits > 0
          ? ((totals.units - previousUnits) / previousUnits) * 100
          : null;
        return {
          id,
          name: medicine.brand ? `${medicine.brand} ${medicine.strength}` : 'Unknown medicine',
          detail: medicine.generic,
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

  private readonly lastSevenDays = computed(() => {
    const daily = this.reports.sales()?.daily ?? [];
    const days = daily.slice(-7);
    return {
      categories: days.map((day) =>
        new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: '2-digit' }).format(
          localDate(day.date)
        )
      ),
      data: days.map((day) => Math.round(day.revenue * 100) / 100)
    };
  });

  readonly series = computed<ApexAxisChartSeries>(() => [
    { name: 'Revenue', data: this.lastSevenDays().data }
  ]);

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

  readonly xaxis = computed<ApexXAxis>(() => ({
    categories: this.lastSevenDays().categories,
    labels: { style: { colors: '#3f3f3f', fontSize: '13px' } },
    axisBorder: { show: false },
    axisTicks: { show: false }
  }));

  readonly yaxis = computed<ApexYAxis>(() => ({
    min: 0,
    max: niceAxisMax(this.lastSevenDays().data),
    tickAmount: 4,
    labels: {
      style: { colors: '#3f3f3f', fontSize: '12px' },
      formatter: (value) =>
        value >= 1000 ? `${Math.round(value / 1000)}k` : `${Math.round(value)}`
    }
  }));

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
    void this.reports.loadSales(this.current);
    void this.reports.loadMargins(this.current);
    void this.reports.fetchSales(this.prior).then((summary) =>
      this.priorTotals.set(summary?.totals ?? null)
    );
    void this.reports.medicineMargins(this.current).then((rows) => this.currentMedicines.set(rows));
    void this.reports.medicineMargins(this.prior).then((rows) => this.priorMedicines.set(rows));
  }

  private changeLabel(delta: number | null): string {
    if (delta === null) return 'No sales in the prior 30 days';
    return `${delta >= 0 ? '↑' : '↓'} ${Math.abs(delta).toFixed(1)}% vs previous 30 days`;
  }
}

const EMPTY_TOTALS: MoneyTotals = { revenue: 0, cost: 0, margin: 0, marginPct: 0, units: 0 };

function localDate(iso: string): Date {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

function niceAxisMax(data: number[]): number {
  const peak = Math.max(...data, 0);
  if (peak <= 0) return 500;
  const magnitude = Math.pow(10, Math.floor(Math.log10(peak)));
  const step = magnitude / 2;
  return Math.ceil(peak / step) * step;
}
