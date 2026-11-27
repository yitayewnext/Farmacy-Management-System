import { TestBed } from '@angular/core/testing';
import { InventoryStore } from './inventory';
import { ProcurementStore } from './procurement';

describe('seeded goods receipts', () => {
  let inventory: InventoryStore;
  let procurement: ProcurementStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    inventory = TestBed.inject(InventoryStore);
    procurement = TestBed.inject(ProcurementStore);
  });

  afterEach(() => TestBed.resetTestingModule());

  it('records the same expiry as the inventory batch it created', () => {
    for (const receipt of procurement.receipts()) {
      for (const line of receipt.lines) {
        const label = `${receipt.number} · ${line.batchNo}`;
        const batch = inventory
          .batches()
          .find((item) => item.medicineId === line.medicineId && item.batchNo === line.batchNo);

        expect(batch, label).toBeDefined();
        expect(batch?.expiry, label).toBe(line.expiry);
      }
    }
  });

  it('never leaves more stock on a batch than the receipt brought in', () => {
    for (const receipt of procurement.receipts()) {
      for (const line of receipt.lines) {
        const remaining = inventory
          .batches()
          .filter((item) => item.medicineId === line.medicineId && item.batchNo === line.batchNo)
          .reduce((total, item) => total + item.qty, 0);

        expect(remaining, `${receipt.number} · ${line.batchNo}`).toBeLessThanOrEqual(line.qty);
      }
    }
  });

  it('keeps purchase-order received quantities equal to the receipts', () => {
    for (const receipt of procurement.receipts()) {
      if (!receipt.poId) continue;
      const order = procurement.orders().find((item) => item.id === receipt.poId);
      expect(order).toBeDefined();

      for (const line of receipt.lines) {
        const poLine = order?.lines.find((item) => item.medicineId === line.medicineId);
        expect(poLine?.receivedQty, `${receipt.number} · ${line.medicineId}`).toBe(line.qty);
      }
    }
  });
});

describe('purchase master data', () => {
  let inventory: InventoryStore;
  let procurement: ProcurementStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    inventory = TestBed.inject(InventoryStore);
    procurement = TestBed.inject(ProcurementStore);
  });

  afterEach(() => TestBed.resetTestingModule());

  it('renames a supplier and relinks every supplied medicine', () => {
    const supplier = procurement.supplierById('sup-01')!;
    const catalog = [...supplier.catalog];

    const updated = procurement.updateSupplier('sup-01', {
      name: 'EPSA Supply Agency',
      contactPerson: supplier.contactPerson,
      phone: supplier.phone,
      email: supplier.email,
      address: supplier.address,
      tin: supplier.tin,
      terms: supplier.terms,
      creditLimit: supplier.creditLimit,
      paymentMethod: supplier.paymentMethod,
      leadTimeDays: supplier.leadTimeDays,
      notes: supplier.notes
    });

    expect(updated?.name).toBe('EPSA Supply Agency');
    expect(procurement.supplierById('sup-01')?.catalog).toEqual(catalog);
    expect(inventory.medicineById('med-01')?.supplier).toBe('EPSA Supply Agency');
    expect(procurement.batchesForSupplier('sup-01')).not.toHaveLength(0);
  });

  it('rejects a rename that duplicates another supplier', () => {
    const supplier = procurement.supplierById('sup-01')!;

    const updated = procurement.updateSupplier('sup-01', {
      name: 'Surgipharm',
      contactPerson: supplier.contactPerson,
      phone: supplier.phone,
      email: supplier.email,
      address: supplier.address,
      tin: supplier.tin,
      terms: supplier.terms,
      creditLimit: supplier.creditLimit,
      paymentMethod: supplier.paymentMethod,
      leadTimeDays: supplier.leadTimeDays,
      notes: supplier.notes
    });

    expect(updated).toBeUndefined();
    expect(procurement.supplierById('sup-01')?.name).toBe('EPSA');
  });

  it('cancels outstanding orders but not fully received ones', () => {
    const partial = procurement.orderById('po-04')!;
    const received = procurement.orderById('po-05')!;

    expect(procurement.cancelOrder(received.id, 'Too late')).toBeUndefined();

    const cancelled = procurement.cancelOrder(partial.id, 'Supplier discontinued the line');

    expect(cancelled?.status).toBe('cancelled');
    expect(cancelled?.cancelReason).toBe('Supplier discontinued the line');
    expect(cancelled?.cancelledAt).toBeTruthy();
    expect(cancelled?.lines.map((line) => line.receivedQty)).toEqual(
      partial.lines.map((line) => line.receivedQty)
    );
    expect(procurement.openOrders().some((order) => order.id === partial.id)).toBe(false);
    expect(procurement.cancelOrder(partial.id, 'Again')).toBeUndefined();
  });
});
