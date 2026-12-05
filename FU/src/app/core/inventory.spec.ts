import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblem } from './api/api-problem';
import { mockWorkspace } from './testing/mock-workspace';
import { InventoryStore } from './inventory';
import { ApiSessionStore } from './api/api-session';
import { MEDICINES } from './testing/inventory-fixtures';

const medicine = { ...MEDICINES[0], available: 5, preferredSupplierName: 'Supplier', preferredSupplierId: 'supplier' };

describe('InventoryStore', () => {
  it('loads branch stock, server KPIs, and reorder quantities', async () => {
    const { api } = mockWorkspace();
    api.allPages.mockImplementation((path: string) => of(path === 'inventory/medicines' ? [medicine] : []));
    api.get.mockImplementation((path: string) => of(path === 'inventory/kpis'
      ? { totalUnits: 42, stockValue: 31, outOfStockCount: 1 }
      : [{ medicineId: medicine.id, suggestedQty: 12, estimatedCost: 35 }]));
    const store = TestBed.inject(InventoryStore);
    await store.load();
    expect(api.allPages).toHaveBeenCalledWith('inventory/medicines', { params: { branchId: 'branch-bole' } });
    expect(store.totalUnits()).toBe(42);
    expect(store.stockValue()).toBe(31);
    expect(store.reorderRows()[0].suggestedQty).toBe(12);
  });

  it('sends signed write-off quantities and surfaces authorization errors', async () => {
    const { api } = mockWorkspace();
    api.post.mockReturnValue(throwError(() => new ApiProblem(403, [{ field: '', message: 'Forbidden' }])));
    const store = TestBed.inject(InventoryStore);
    const result = await store.logAdjustment({ medicineId: 'med', batchId: 'batch', qty: 2, reason: 'Expired', note: '' });
    expect(result).toBeUndefined();
    expect(api.post).toHaveBeenCalledWith('inventory/adjustments', expect.objectContaining({
      medicineId: 'med', batchId: 'batch', quantityDelta: -2, branchId: 'branch-bole'
    }));
    expect(store.error()).toBe('Forbidden');
  });

  it('clears branch data when signed out', async () => {
    const { api } = mockWorkspace();
    api.allPages.mockImplementation((path: string) => of(path === 'inventory/medicines' ? [medicine] : []));
    const store = TestBed.inject(InventoryStore);
    await store.load();
    expect(store.medicines()).toHaveLength(1);
    TestBed.inject(ApiSessionStore).clear();
    expect(store.medicines()).toEqual([]);
  });
});
