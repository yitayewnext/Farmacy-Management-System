import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblem } from './api/api-problem';
import { mockWorkspace } from './testing/mock-workspace';
import { ReportsStore } from './reports';

describe('ReportsStore', () => {
  it('loads invoice lines as its sales ledger and excludes void invoices', async () => {
    const { api } = mockWorkspace();
    const invoice = {
      id: 'open', number: 'INV-01', issuedAt: '2026-12-05', lines: [{ medicineId: 'med', quantity: 2, unitPrice: 25 }],
      stockAllocations: []
    };
    api.allPages.mockImplementation((path: string) => of(path === 'billing/invoices'
      ? [invoice, { ...invoice, id: 'void', number: 'INV-02', voidedAt: '2026-12-05' }] : []));
    const store = TestBed.inject(ReportsStore);
    await store.load();
    expect(store.salesLedger()).toEqual([{ medicineId: 'med', qty: 2, unitPrice: 25, at: '2026-12-05', reference: 'INV-01' }]);
    expect(store.totals(store.salesLedger()).revenue).toBe(50);
  });
});
