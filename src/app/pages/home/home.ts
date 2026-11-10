import { Component } from '@angular/core';
import {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexFill,
  ApexGrid,
  ApexMarkers,
  ApexStroke,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
  ChartComponent
} from 'ng-apexcharts';
import { StatCardComponent } from '../../shared/components/stat-card/stat-card';
import { BadgeComponent } from '../../shared/components/badge/badge';
import { CURRENT_USER } from '../../core/user';

type DashboardRange = 'today' | '6d' | '7d' | '30d' | '90d' | '12m' | 'custom';

const CHART_RANGES: Record<
  Exclude<DashboardRange, 'custom'>,
  { categories: string[]; data: number[] }
> = {
  today: {
    categories: ['8 AM', '10 AM', '12 PM', '2 PM', '4 PM', '6 PM'],
    data: [1800, 3200, 2800, 5600, 7400, 9100]
  },
  '6d': {
    categories: ['Monday', '', 'Tuesday', '', 'Wednesday', '', 'Thursday', '', 'Friday', '', 'Saturday'],
    data: [5000, 3000, 10000, 7500, 13800, 7200, 12000, 8200, 14800, 13500, 19000]
  },
  '7d': {
    categories: ['Sunday', '', 'Monday', '', 'Tuesday', '', 'Wednesday', '', 'Thursday', '', 'Friday', '', 'Saturday'],
    data: [3800, 2600, 5200, 4100, 9200, 7400, 12800, 8500, 14200, 11200, 15800, 13700, 19000]
  },
  '30d': {
    categories: ['1', '', '6', '', '11', '', '16', '', '21', '', '26', '', '30'],
    data: [4200, 5800, 3900, 7200, 6300, 9200, 7600, 11800, 8500, 13100, 9700, 15400, 18500]
  },
  '90d': {
    categories: ['12 weeks ago', '', '10 weeks ago', '', '8 weeks ago', '', '6 weeks ago', '', '4 weeks ago', '', '2 weeks ago', '', 'This week'],
    data: [5200, 6800, 4500, 8300, 7200, 10500, 9100, 13200, 10100, 14800, 12600, 16900, 19400]
  },
  '12m': {
    categories: ['Jan', '', 'Mar', '', 'May', '', 'Jul', '', 'Sep', '', 'Nov', ''],
    data: [5200, 6300, 5900, 8100, 7400, 10200, 9300, 12600, 11200, 14900, 13600, 18500]
  }
};

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [ChartComponent, StatCardComponent, BadgeComponent],
  templateUrl: './home.html',
  styleUrl: './home.scss'
})
export class HomeComponent {
  user = CURRENT_USER;

  stats = [
    { label: 'Total Sales', value: '$12,560', change: '12%' },
    { label: 'Total Users', value: '8600', change: '8%' },
    { label: 'New Orders', value: '480', change: '15%' },
    { label: 'Conversion rate', value: '4.8%', change: '2%' }
  ];

  orders = [
    { customer: 'Ayesha Khan', product: 'Laptop', amount: '$450', status: 'Pending', variant: 'warning' as const },
    { customer: 'Hina ali', product: 'Headphones', amount: '$89', status: 'Shipped', variant: 'info' as const },
    { customer: 'Mujeeb akhtar', product: 'Watch', amount: '$50', status: 'Delivered', variant: 'success' as const }
  ];

  selectedRange: DashboardRange = '6d';
  customStart = '';
  customEnd = '';
  rangeError = '';

  series: ApexAxisChartSeries = [
    { name: 'Sales', data: CHART_RANGES['6d'].data }
  ];

  chart: ApexChart = {
    type: 'area',
    height: 210,
    toolbar: { show: false },
    zoom: { enabled: false },
    sparkline: { enabled: false },
    fontFamily: 'Inter, sans-serif'
  };

  dataLabels: ApexDataLabels = {
    enabled: false
  };

  stroke: ApexStroke = {
    curve: 'smooth',
    width: 2,
    colors: ['#f5a30a']
  };

  fill: ApexFill = {
    type: 'gradient',
    gradient: {
      shadeIntensity: 1,
      opacityFrom: 0.55,
      opacityTo: 0.08,
      stops: [0, 100]
    }
  };

  markers: ApexMarkers = {
    size: 3.5,
    colors: ['#f5a30a'],
    strokeColors: '#f5a30a',
    strokeWidth: 0,
    hover: { size: 5 }
  };

  grid: ApexGrid = {
    borderColor: '#f0f0f0',
    strokeDashArray: 0,
    xaxis: { lines: { show: false } },
    yaxis: { lines: { show: true } },
    padding: { top: 0, right: 10, bottom: 0, left: 10 }
  };

  xaxis: ApexXAxis = {
    categories: CHART_RANGES['6d'].categories,
    labels: {
      style: { colors: '#a3a3a3', fontSize: '11px', fontFamily: 'Inter, sans-serif' },
      hideOverlappingLabels: false
    },
    axisBorder: { show: false },
    axisTicks: { show: false }
  };

  yaxis: ApexYAxis = {
    min: 0,
    max: 20000,
    tickAmount: 4,
    labels: {
      style: { colors: '#a3a3a3', fontSize: '11px', fontFamily: 'Inter, sans-serif' },
      formatter: (value) => (value === 0 ? '0k' : `${Math.round(value / 1000)}k`)
    }
  };

  tooltip: ApexTooltip = {
    theme: 'light'
  };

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
      this.updateChart(CHART_RANGES[value].categories, CHART_RANGES[value].data);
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

  private updateCustomRange(): void {
    if (!this.customStart || !this.customEnd) return;

    const start = new Date(`${this.customStart}T00:00:00`);
    const end = new Date(`${this.customEnd}T00:00:00`);
    if (end < start) {
      this.rangeError = 'End date must be on or after the start date.';
      return;
    }

    this.rangeError = '';
    const intervalCount = Math.min(
      12,
      Math.max(2, Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1)
    );
    const categories = Array.from({ length: intervalCount }, (_, index) => {
      const timestamp =
        start.getTime() +
        ((end.getTime() - start.getTime()) * index) / (intervalCount - 1);
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric'
      }).format(new Date(timestamp));
    });
    const data = categories.map((_, index) => 3500 + ((index * 1873 + 2400) % 14500));
    this.updateChart(categories, data);
  }

  private updateChart(categories: string[], data: number[]): void {
    this.series = [{ name: 'Sales', data }];
    this.xaxis = { ...this.xaxis, categories };
  }
}
