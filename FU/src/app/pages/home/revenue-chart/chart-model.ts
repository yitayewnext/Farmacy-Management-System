import { formatPrice } from '../../../core/inventory';

export interface ChartPoint {
  x: number;
  y: number;
  value: number;
  label: string;
  axisLabel: string;
  tip: string;
}

export interface ChartTick {
  y: number;
  text: string;
}

export interface ChartModel {
  points: ChartPoint[];
  line: string;
  area: string;
  ticks: ChartTick[];
}

const PLOT_TOP = 8;
const PLOT_BOTTOM = 100;

export function emptyChartModel(): ChartModel {
  return { points: [], line: '', area: '', ticks: buildTicks(500) };
}

export function buildChartModel(
  labels: readonly string[],
  values: readonly number[],
  axisMax: number
): ChartModel {
  const span = PLOT_BOTTOM - PLOT_TOP;
  const single = labels.length === 1;
  const denominator = single ? 1 : labels.length - 1;
  const labelStep = labels.length > 7 ? 2 : 1;

  const points: ChartPoint[] = labels.map((label, index) => {
    const value = values[index] ?? 0;
    return {
      x: round(single ? 50 : (index / denominator) * 100),
      y: round(PLOT_BOTTOM - (value / axisMax) * span),
      value,
      label,
      axisLabel: index % labelStep === 0 ? label : '',
      tip: formatPrice(value)
    };
  });

  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`)
    .join(' ');
  const area =
    points.length > 0
      ? `M${points[0].x},${PLOT_BOTTOM} ${points
          .map((point) => `L${point.x},${point.y}`)
          .join(' ')} L${points[points.length - 1].x},${PLOT_BOTTOM} Z`
      : '';

  return { points, line, area, ticks: buildTicks(axisMax) };
}

export function niceAxisMax(data: readonly number[]): number {
  const peak = Math.max(...data, 0);
  if (peak <= 0) return 500;
  const magnitude = Math.pow(10, Math.floor(Math.log10(peak)));
  const step = magnitude / 2;
  return Math.ceil(peak / step) * step;
}

function buildTicks(axisMax: number): ChartTick[] {
  const span = PLOT_BOTTOM - PLOT_TOP;
  return [1, 0.75, 0.5, 0.25, 0].map((fraction) => ({
    y: round(PLOT_BOTTOM - fraction * span),
    text: axisText(axisMax * fraction)
  }));
}

function axisText(value: number): string {
  if (value >= 1000) {
    const thousands = value / 1000;
    return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
  }
  return `${Math.round(value)}`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
