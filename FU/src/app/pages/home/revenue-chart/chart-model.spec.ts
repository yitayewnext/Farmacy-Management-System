import { describe, expect, it } from 'vitest';
import { buildChartModel } from './chart-model';

describe('landing revenue chart model', () => {
  it('spreads points across the plot and maps values to the axis', () => {
    const model = buildChartModel(['Mon', 'Tue', 'Wed'], [0, 50, 100], 100);

    expect(model.points.map((point) => point.x)).toEqual([0, 50, 100]);
    expect(model.points[0].y).toBe(100);
    expect(model.points[1].y).toBe(54);
    expect(model.points[2].y).toBe(8);
  });

  it('closes the area path along the baseline', () => {
    const model = buildChartModel(['Mon', 'Tue'], [10, 20], 100);

    expect(model.area.startsWith('M0,100')).toBe(true);
    expect(model.area.endsWith('L100,100 Z')).toBe(true);
  });

  it('thins x-axis labels when there are more than seven points', () => {
    const labels = Array.from({ length: 10 }, (_, index) => `D${index}`);
    const model = buildChartModel(labels, labels.map(() => 5), 10);

    expect(model.points.filter((point) => point.axisLabel !== '')).toHaveLength(5);
    expect(model.points[1].axisLabel).toBe('');
    expect(model.points[2].axisLabel).toBe('D2');
  });

  it('centers a single point', () => {
    const model = buildChartModel(['Today'], [42], 100);

    expect(model.points[0].x).toBe(50);
  });

  it('formats ticks from the axis maximum', () => {
    const model = buildChartModel(['A', 'B'], [0, 2000], 2000);

    expect(model.ticks.map((tick) => tick.text)).toEqual(['2k', '1.5k', '1k', '500', '0']);
  });
});
