import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblem } from './api/api-problem';
import { mockWorkspace } from './testing/mock-workspace';
import { ProcurementStore } from './procurement';

describe('ProcurementStore', () => {
  it('uses server numbers and preserves draft status', async () => {
    const { api } = mockWorkspace();
    const dto = { id: 'po', number: 'PO-2026-0001', status: 'draft', createdByName: 'Buyer', lines: [] };
    api.post.mockReturnValue(of(dto));
    const store = TestBed.inject(ProcurementStore);
    const draft = { supplierId: 'supplier', expectedAt: '2026-12-09', note: '', lines: [] };
    const order = await store.createPo(draft);
    expect(api.post).toHaveBeenCalledWith('procurement/orders', { ...draft, branchId: 'branch-bole' });
    expect(order?.number).toBe(dto.number);
    expect(store.draftOrders()).toHaveLength(1);

    api.post.mockReturnValue(of({ ...dto, status: 'sent' }));
    await store.sendOrder(dto.id);
    expect(api.post).toHaveBeenLastCalledWith('procurement/orders/po/send');
    expect(store.openOrders()).toHaveLength(1);
  });

  it('refreshes batch and PO state after receiving a delivery', async () => {
    const { api } = mockWorkspace();
    api.post.mockReturnValue(of({ id: 'receipt', lines: [], receivedByName: 'Receiver', purchaseOrderId: 'po' }));
    const store = TestBed.inject(ProcurementStore);
    await store.receiveDelivery({
      poId: 'po', receivedAt: '', note: '', lines: [
        { medicineId: 'med', batchNo: 'lot', mfgDate: '', expiry: '2027-01-01', qty: 5, unitCost: 7, shelf: '' }
      ]
    });
    expect(api.post).toHaveBeenCalledWith('procurement/receipts', expect.objectContaining({
      purchaseOrderId: 'po', branchId: 'branch-bole',
      lines: [expect.objectContaining({ quantity: 5, mfgDate: null })]
    }));
    expect(api.allPages).toHaveBeenCalledWith('procurement/orders', { params: { branchId: 'branch-bole' } });
    expect(api.allPages).toHaveBeenCalledWith('inventory/batches', expect.anything());
  });
});
