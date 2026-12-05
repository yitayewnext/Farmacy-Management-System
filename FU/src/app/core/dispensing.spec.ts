import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblem } from './api/api-problem';
import { mockWorkspace } from './testing/mock-workspace';
import { DispensingStore } from './dispensing';

describe('DispensingStore', () => {
  it('releases outstanding units through the atomic dispense endpoint', async () => {
    const { api } = mockWorkspace();
    const rx = { id: 'rx', branchId: 'branch-bole', status: 'pending', lines: [{ medicineId: 'med', quantity: 6, dispensedQty: 2 }] };
    api.allPages.mockImplementation((path: string) => of(path === 'dispensing/prescriptions' ? [rx] : []));
    api.post.mockReturnValue(of({ id: 'dispense', receiptNumber: 'RCT-001', total: 26.7, lines: [{ quantity: 4 }] }));
    const store = TestBed.inject(DispensingStore);
    await store.load();
    const result = await store.dispense('rx');
    expect(api.post).toHaveBeenCalledExactlyOnceWith('dispensing/dispenses', {
      prescriptionId: 'rx', branchId: 'branch-bole', note: null,
      lines: [{ medicineId: 'med', quantity: 4, instruction: null }]
    });
    expect(result?.receiptNumber).toBe('RCT-001');
    expect(result?.total).toBe(26.7);
    expect(result?.lines[0].qty).toBe(4);
  });

  it('preserves server safety warnings for the selected prescription', async () => {
    const { api } = mockWorkspace();
    const warning = { level: 'danger', title: 'Allergy', detail: 'Documented allergy' };
    api.get.mockReturnValue(of([warning]));
    const store = TestBed.inject(DispensingStore);
    expect(await store.loadWarnings('rx')).toBe(true);
    expect(api.get).toHaveBeenCalledWith('dispensing/prescriptions/rx/interactions');
    expect(store.warningsFor('rx')).toEqual([warning]);
  });
});
