import { Component } from '@angular/core';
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

@Component({
  selector: 'app-analytics',
  standalone: true,
  imports: [ChartComponent, StatCardComponent],
  templateUrl: './analytics.html',
  styleUrl: './analytics.scss'
})
export class AnalyticsComponent {
  stats = [
    { label: 'Total Reveneu', value: '$12,560', change: '12%' },
    { label: 'TotalOrders', value: '$460', change: '15%' },
    { label: 'Visitors', value: '8,990', change: '8%' }
  ];

  products = [
    { name: 'Laptop', sales: 15, growth: '8%' },
    { name: 'Headphones', sales: 20, growth: '12%' },
    { name: 'Watch', sales: 80, growth: '20%' }
  ];

  traffic = [
    { label: 'Direct', value: '45%', color: '#f59e0b' },
    { label: 'Social Media', value: '30%', color: '#fb923c' },
    { label: 'Referral', value: '20%', color: '#fbbf24' },
    { label: 'Others', value: '15%', color: '#fdba74' }
  ];

  series: ApexAxisChartSeries = [
    { name: 'Sales', data: [12500, 14500, 11000, 17000, 14800, 19000] }
  ];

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

  colors = ['#f5a30a', '#f5a30a', '#f5a30a', '#f5a30a', '#f5a30a', '#ea8c00'];

  grid: ApexGrid = {
    borderColor: '#f1f1f1',
    xaxis: { lines: { show: false } }
  };

  xaxis: ApexXAxis = {
    categories: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    labels: { style: { colors: '#b0b0b0', fontSize: '12px' } },
    axisBorder: { show: false },
    axisTicks: { show: false }
  };

  yaxis: ApexYAxis = {
    min: 0,
    max: 20000,
    tickAmount: 4,
    labels: {
      style: { colors: '#b0b0b0', fontSize: '12px' },
      formatter: (value) => `${Math.round(value / 1000)}k`
    }
  };

  tooltip: ApexTooltip = { theme: 'light' };

  donutSeries = [45, 30, 20, 15];

  donutChart: ApexChart = {
    type: 'donut',
    height: 190,
    fontFamily: 'Inter, sans-serif'
  };

  donutLabels = ['Direct', 'Social Media', 'Referral', 'Others'];

  donutColors = ['#f59e0b', '#fb923c', '#fbbf24', '#fdba74'];

  donutLegend: ApexLegend = { show: false };

  donutPlot: ApexPlotOptions = {
    pie: {
      donut: { size: '72%' },
      expandOnClick: false
    }
  };

  donutStroke: ApexStroke = { width: 0 };

  donutFill: ApexFill = { type: 'solid' };
}
