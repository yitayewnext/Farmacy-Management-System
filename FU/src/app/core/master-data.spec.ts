import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { BillingStore } from './billing';
import { DispensingStore } from './dispensing';
import { InventoryStore, internalBarcode } from './inventory';
import { NotificationStore } from './notifications';
import { ProcurementStore } from './procurement';
import { mockWorkspace } from './testing/mock-workspace';

describe('master data maintenance', () => {
  it('builds stable in-store EAN-13 barcodes with a valid check digit', () => {
    expect(internalBarcode(1)).toBe('2000000000015');
    expect(internalBarcode(1)).toBe(internalBarcode(1));
    expect(internalBarcode(42)).toHaveLength(13);
    expect(internalBarcode(42).startsWith('200')).toBe(true);
  });

  it('corrects batches with a reason and restores archived medicines', async () => {
    const { api } = mockWorkspace();
    const store = TestBed.inject(InventoryStore);
    api.put.mockReturnValue(of({ id: 'batch', medicineId: 'med', batchNo: 'L1', quantityOnHand: 3, receivedAt: '', expiryState: 'healthy' }));
    await store.updateBatch('batch', { expiry: '2027-06-30', unitCost: 5, location: ' Shelf B2 ', reason: ' misread ' });
    expect(api.put).toHaveBeenCalledWith('inventory/batches/batch', {
      expiry: '2027-06-30', unitCost: 5, location: 'Shelf B2', reason: 'misread'
    });

    api.post.mockReturnValue(of({ id: 'med', form: 'Tablet', schedule: 'OTC', isArchived: false }));
    await store.restoreMedicine('med');
    expect(api.post).toHaveBeenCalledWith('inventory/medicines/med/restore');
    expect(api.allPages).toHaveBeenCalledWith('inventory/medicines', { params: { includeArchived: true } });
  });

  it('edits draft orders, archives suppliers and cancels pending returns', async () => {
    const { api } = mockWorkspace();
    const store = TestBed.inject(ProcurementStore);
    api.put.mockReturnValue(of({ id: 'po', number: 'PO-1', status: 'draft', createdByName: 'Buyer', lines: [] }));
    const draft = { supplierId: 'supplier', expectedAt: '2026-12-20', note: ' revised ', lines: [] };
    await store.updatePo('po', draft);
    expect(api.put).toHaveBeenCalledWith('procurement/orders/po', expect.objectContaining({ note: 'revised', branchId: 'branch-bole' }));

    const supplier = { id: 'supplier', name: 'Supplier', licence: '', catalog: [], status: 'active', isArchived: true };
    api.post.mockReturnValue(of(supplier));
    await store.archiveSupplier('supplier');
    expect(api.post).toHaveBeenCalledWith('procurement/suppliers/supplier/archive');
    expect(store.archivedSuppliers().map((item) => item.id)).toEqual(['supplier']);

    api.post.mockReturnValue(of({ id: 'ret', quantity: 2, reason: 'Recall', status: 'cancelled' }));
    const cancelled = await store.cancelReturn('ret', ' refused ');
    expect(api.post).toHaveBeenLastCalledWith('procurement/returns/ret/cancel', { reason: 'refused' });
    expect(cancelled?.status).toBe('cancelled');
  });

  it('edits pending prescriptions and archives clinical and billing records', async () => {
    const { api } = mockWorkspace();
    const dispensing = TestBed.inject(DispensingStore);
    api.put.mockReturnValue(of({ id: 'rx', number: 'RX-1', status: 'pending', lines: [] }));
    await dispensing.editPrescription('rx', {
      patientId: 'p', doctorId: 'd', issuedAt: '2026-12-10', uploadedFile: '', attachmentId: null, note: '',
      lines: [{ medicineId: 'm', qty: 4, instruction: 'bd' }]
    });
    expect(api.put).toHaveBeenCalledWith('dispensing/prescriptions/rx', expect.objectContaining({
      lines: [{ medicineId: 'm', quantity: 4, instruction: 'bd' }]
    }));

    api.post.mockReturnValue(of({}));
    expect(await dispensing.archiveDoctor('d')).toBe(true);
    expect(api.post).toHaveBeenCalledWith('dispensing/doctors/d/archive');

    const billing = TestBed.inject(BillingStore);
    expect(await billing.archiveAccount('acc')).toBe(true);
    expect(api.post).toHaveBeenLastCalledWith('billing/accounts/acc/archive');
  });

  it('marks a read alert as unread', async () => {
    const { api } = mockWorkspace();
    api.get.mockReturnValue(of({
      items: [{ id: 'low-stock:med', kind: 'low-stock', severity: 'warning', read: true }],
      counts: { lowStock: 1, expiry: 0, claim: 0, requisition: 0, transfer: 0, summary: 0 }, total: 1, unread: 0
    }));
    api.delete.mockReturnValue(of({ affected: 1 }));
    const store = TestBed.inject(NotificationStore);
    await store.load();
    await store.markUnread('low-stock:med');
    expect(api.delete).toHaveBeenCalledWith('notifications/read/low-stock%3Amed');
  });
});
