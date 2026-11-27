import { Component, input } from '@angular/core';
import { ChartModel } from './chart-model';

@Component({
  selector: 'app-revenue-chart',
  standalone: true,
  templateUrl: './revenue-chart.html',
  styleUrl: './revenue-chart.scss'
})
export class RevenueChartComponent {
  readonly model = input.required<ChartModel>();
  readonly summary = input.required<string>();
}
