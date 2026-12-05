import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblem } from './api/api-problem';
import { mockWorkspace } from './testing/mock-workspace';
import { BranchesStore } from './branches';

describe('BranchesStore', () => {
  it('uses API document numbers and retains batch allocations through dispatch', async () => {
    const { api } = mockWorkspace();
    const dto = {
      id: 'transfer', number: 'TRF-014', fromBranchId: 'branch-bole', toBranchId: 'branch-two',
      status: 'In transit', lines: [{ medicineId: 'med', quantity: 2, allocations: [{ batchNo: 'lot', expiry: '2027-01-01', quantity: 2 }] }]
    };
    api.allPages.mockImplementation((path: string) => of(path === 'branch-operations/transfers' ? [dto] : []));
    api.post.mockReturnValue(of(dto));
    api.get.mockImplementation((path: string) => of(path.endsWith('/kpis') ? {} : []));
    const store = TestBed.inject(BranchesStore);
    const result = await store.dispatchTransfer('transfer');
    expect(api.post).toHaveBeenCalledWith('branch-operations/transfers/transfer/dispatch', null);
    expect(result.message).toContain('TRF-014');
    expect(store.transfers()[0].lines[0].batches?.[0]).toMatchObject({ batchNo: 'lot', qty: 2 });
  });

  it('does not invent a successful transfer when branch access is denied', async () => {
    const { api } = mockWorkspace();
    api.post.mockReturnValue(throwError(() => new ApiProblem(403, [{ field: '', message: 'Outside branch' }])));
    const store = TestBed.inject(BranchesStore);
    expect(await store.receiveTransfer('transfer')).toEqual({ ok: false, message: 'Outside branch' });
    expect(store.transfers()).toEqual([]);
  });
});
