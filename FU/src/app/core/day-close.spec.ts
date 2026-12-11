import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblem } from './api/api-problem';
import { mockWorkspace } from './testing/mock-workspace';
import { DayCloseStore } from './day-close';

describe('DayCloseStore', () => {
  it('loads the server preview and keeps the server close number', async () => {
    const { api } = mockWorkspace();
    const date = '2026-12-05';
    const dto = { id: 'close', number: 'Z-2026-0007', businessDate: date, snapshot: {
      drawerCounted: 42, drawerExpected: 40, drawerVariance: 2
    }};
    api.get.mockReturnValue(of(dto));
    api.post.mockReturnValue(of(dto));
    const store = TestBed.inject(DayCloseStore);
    await store.loadPreview(date);
    expect(store.hasPreview(date)).toBe(true);
    expect(store.snapshot(date, 50).drawerVariance).toBe(10);
    await store.closeDay(date, 42, 'Counted at counter');
    expect(api.post).toHaveBeenCalledWith('finance/day-closes', {
      branchId: expect.any(String), businessDate: date, countedCash: 42, notes: 'Counted at counter'
    });
    expect(store.closeFor(date)?.zNumber).toBe(dto.number);
    expect(store.closeFor(date)?.snapshot.drawerVariance).toBe(2);
  });
});
