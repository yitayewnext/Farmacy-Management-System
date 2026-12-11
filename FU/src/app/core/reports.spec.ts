import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { mockWorkspace } from './testing/mock-workspace';
import { signInAs } from './testing/sign-in';
import {
  ReportsStore,
  rangeEndingDaysAgo,
  rangeForDates,
  rangeForDays,
  rangeParams
} from './reports';

const medicine = {
  id: 'med', generic: 'Amoxicillin', brand: 'Amoxil', form: 'Capsule', strength: '500 mg',
  category: 'Antibiotics', schedule: 'Rx', controlledSchedule: '', sku: 'SKU-1', barcode: '',
  unitPrice: 10, costPrice: 6, reorderMin: 5, reorderMax: 50, onHand: 20, stockState: 'in-stock'
};

const movementRow = (band: string, capital: number) => ({
  medicine, units: band === 'dead' ? 0 : 4, velocity: 0.1, daysCover: null, capital, band
});

const expiry = {
  days: 90, from: null, to: null, atRiskDays: 30, writeOffValue: 12, atRiskValue: 30, expiredValue: 6,
  writeOffs: [{ id: 'w', medicineId: 'med', medicine, batchNo: 'B1', qty: 2, value: 12,
    loggedAt: '2026-12-01T08:00:00Z', user: 'Selam', note: '' }],
  byCategory: [],
  atRiskBatches: [{ batchId: 'b2', medicineId: 'med', medicineName: 'Amoxil 500 mg', batchNo: 'B2',
    branchId: 'br', branchName: 'Bole', expiry: '2026-12-20', qty: 5, value: 30, quarantined: false }],
  expiredBatches: []
};

describe('report ranges', () => {
  it('sends days for a rolling window and dates for an explicit one', () => {
    expect(rangeParams(rangeForDays(90))).toEqual({ days: 90 });
    expect(rangeParams(rangeForDates('2026-11-01', '2026-11-30'))).toEqual({
      from: '2026-11-01', to: '2026-11-30'
    });
    expect(rangeForDates('2026-11-01', '2026-11-30')?.days).toBe(30);
    expect(rangeForDates('2026-11-30', '2026-11-01')).toBeNull();
  });

  it('builds a closed window that ends some days before today', () => {
    const today = new Date(2026, 11, 11);
    expect(rangeEndingDaysAgo(30, 0, today)).toEqual({ days: 30, from: '2026-11-12', to: '2026-12-11' });
    expect(rangeEndingDaysAgo(30, 30, today)).toEqual({ days: 30, from: '2026-10-13', to: '2026-11-11' });
  });
});

describe('ReportsStore', () => {
  it('loads movement from the API for the requested window', async () => {
    const { api } = mockWorkspace();
    api.get.mockReturnValue(of([movementRow('fast', 60), movementRow('dead', 40)]));
    const store = TestBed.inject(ReportsStore);

    await store.loadMovement(rangeForDates('2026-11-01', '2026-11-30')!);

    expect(api.get).toHaveBeenCalledWith('reports/movement', {
      params: { from: '2026-11-01', to: '2026-11-30' }
    });
    expect(store.movement().map((row) => row.band)).toEqual(['fast', 'dead']);
    expect(store.movement()[0].medicine.brand).toBe('Amoxil');
  });

  it('keeps the newest answer when an older request finishes last', async () => {
    const { api } = mockWorkspace();
    const slow = new Subject<unknown>();
    const fast = new Subject<unknown>();
    api.get.mockReturnValueOnce(slow).mockReturnValueOnce(fast);
    const store = TestBed.inject(ReportsStore);

    const first = store.loadMovement(rangeForDays(30));
    const second = store.loadMovement(rangeForDays(90));
    fast.next([movementRow('steady', 10)]);
    fast.complete();
    await second;
    slow.next([movementRow('dead', 99)]);
    slow.complete();
    await first;

    expect(store.movement().map((row) => row.band)).toEqual(['steady']);
  });

  it('builds the hub overview and skips reports the user may not read', async () => {
    const { api } = mockWorkspace();
    signInAs('Store Manager');
    api.get.mockImplementation((path: string) => {
      if (path === 'reports/expiry') return of(expiry);
      if (path === 'reports/movement') return of([movementRow('dead', 40), movementRow('fast', 5), movementRow('dead', 2)]);
      if (path === 'reports/recall/sold-batches') return of(['B1', 'B2']);
      throw new Error(`Unexpected call to ${path}`);
    });
    const store = TestBed.inject(ReportsStore);

    await store.loadOverview();

    const overview = store.overview();
    expect(overview?.deadStockCount).toBe(2);
    expect(overview?.deadStockCapital).toBe(42);
    expect(overview?.margins).toBeNull();
    expect(overview?.controlledEntries).toBeNull();
    expect(overview?.soldBatches).toBe(2);
    expect(overview?.expiry?.atRiskBatches[0].batch.location).toBe('Bole');
    expect(api.get).not.toHaveBeenCalledWith('reports/margins', expect.anything());
    expect(api.get).not.toHaveBeenCalledWith('reports/controlled');
  });

  it('maps controlled entries and downloads exports from the API', async () => {
    const { api } = mockWorkspace();
    api.get.mockReturnValue(of({
      days: null, from: null, to: null,
      summary: { entries: 1, dispensedUnits: 3, returnedUnits: 0, scheduleTwo: 1 },
      rows: [{ id: 'c', medicineId: 'med', medicine, schedule: 'Schedule II', direction: 'Dispensed',
        quantity: 3, patientId: 'p', patient: null, doctorId: 'd', doctorName: 'Dr. Abebe',
        pharmacist: 'Selam', prescriptionId: 'rx', prescriptionNumber: 'RX-1', dispenseId: null,
        branchId: 'br', branchName: 'Bole', loggedAt: '2026-12-01T08:00:00Z', balanceAfter: 17, note: '' }]
    }));
    const store = TestBed.inject(ReportsStore);

    await store.loadControlled(null);
    await store.export('controlled', rangeForDays(30));

    expect(api.get).toHaveBeenCalledWith('reports/controlled', { params: {} });
    expect(store.controlled()?.rows[0]).toMatchObject({ qty: 3, schedule: 'Schedule II', doctorName: 'Dr. Abebe' });
    expect(api.download).toHaveBeenCalledWith('reports/export/controlled', 'controlled-report.csv', {
      params: { days: 30 }
    });
  });

  it('clears the recall trace without calling the API when no batch is chosen', async () => {
    const { api } = mockWorkspace();
    const store = TestBed.inject(ReportsStore);

    await store.loadRecall(null);
    await store.searchBatches('   ');

    expect(api.get).not.toHaveBeenCalled();
    expect(store.recall()).toBeNull();
    expect(store.matches()).toEqual([]);
  });
});
