import { TestBed } from '@angular/core/testing';
import {
  AUDIT_MAX_ENTRIES,
  AUDIT_STORAGE_KEY,
  AuditEntry,
  AuditStore,
  setAuditActorProvider
} from './audit';
import { BillingStore } from './billing';
import { InventoryStore } from './inventory';
import { ProcurementStore } from './procurement';

describe('audit trail', () => {
  let store: AuditStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    store = TestBed.inject(AuditStore);
    setAuditActorProvider(() => ({ name: 'Yitayew A.', role: 'Super Admin' }));
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('seeds a compliance log with controlled and write-off coverage', () => {
    expect(store.total()).toBe(14);
    expect(store.criticalCount()).toBe(2);
    expect(store.entries().some((entry) => entry.category === 'controlled')).toBe(true);
    expect(store.entries().some((entry) => entry.category === 'write-off')).toBe(true);
    expect(store.lastEntryAt()).not.toBeNull();
  });

  it('appends new entries at the top with the registered actor', () => {
    const entry = store.log({
      action: 'Unit price changed',
      entity: 'Amoxicillin 500mg capsule',
      detail: 'Unit price increased from 12.00 to 12.50.',
      category: 'pricing',
      severity: 'warning',
      reference: 'SKU-AMX-500'
    });

    expect(store.total()).toBe(15);
    expect(store.entries()[0].id).toBe(entry.id);
    expect(entry.actor).toBe('Yitayew A.');
    expect(entry.role).toBe('Super Admin');
    expect(entry.severity).toBe('warning');
  });

  it('defaults severity to info when the caller omits it', () => {
    const entry = store.log({
      action: 'Signed in',
      entity: 'Workspace',
      detail: 'Signed in from head office.',
      category: 'access'
    });
    expect(entry.severity).toBe('info');
    expect(entry.reference).toBe('');
  });

  it('restores the log from localStorage', () => {
    store.log({
      action: 'Signed out',
      entity: 'Workspace',
      detail: 'Session ended.',
      category: 'access'
    });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const restored = TestBed.inject(AuditStore);
    expect(restored.total()).toBe(15);
    expect(restored.entries()[0].action).toBe('Signed out');
  });

  it('caps the on-disk log at the maximum entry count', () => {
    for (let index = 0; index < AUDIT_MAX_ENTRIES + 5; index += 1) {
      store.log({
        action: 'Stock written off',
        entity: `Item ${index}`,
        detail: 'Synthetic volume entry.',
        category: 'write-off',
        severity: 'warning'
      });
    }

    const persisted = JSON.parse(localStorage.getItem(AUDIT_STORAGE_KEY) ?? '[]') as AuditEntry[];
    expect(store.total()).toBe(AUDIT_MAX_ENTRIES);
    expect(persisted).toHaveLength(AUDIT_MAX_ENTRIES);
  });

  it('records a price change when the inventory store updates a unit price', () => {
    const inventory = TestBed.inject(InventoryStore);
    const medicine = inventory.medicines()[0];
    const updated = inventory.updateMedicinePrice(medicine.id, medicine.unitPrice + 3);

    expect(updated?.unitPrice).toBeCloseTo(medicine.unitPrice + 3, 2);
    expect(store.entries()[0].category).toBe('pricing');
    expect(store.entries()[0].action).toBe('Unit price changed');
    expect(store.entries()[0].reference).toBe(medicine.sku);
  });

  it('ignores a no-op price update instead of writing an audit entry', () => {
    const inventory = TestBed.inject(InventoryStore);
    const medicine = inventory.medicines()[0];
    const before = store.total();

    inventory.updateMedicinePrice(medicine.id, medicine.unitPrice);
    expect(store.total()).toBe(before);
  });

  it('records invoice issues and receipts in the finance category', () => {
    const billing = TestBed.inject(BillingStore);
    const invoice = billing.addInvoice({
      customerId: '',
      walkInName: 'Walk-in customer',
      payerId: '',
      policyId: '',
      onAccount: false,
      lines: [{ medicineId: 'med-01', qty: 1 }],
      note: ''
    })!;

    expect(store.entries()[0].action).toBe('Invoice issued');
    expect(store.entries()[0].category).toBe('finance');
    expect(store.entries()[0].reference).toBe(invoice.number);

    const payment = billing.recordInvoicePayment(invoice.id, {
      amount: 1,
      method: 'Cash',
      note: ''
    })!;

    expect(store.entries()[0].action).toBe('Invoice payment received');
    expect(store.entries()[0].reference).toBe(payment.number);
  });

  it('records procurement supplier and order changes', () => {
    const procurement = TestBed.inject(ProcurementStore);

    procurement.toggleSupplierHold('sup-01');
    expect(store.entries()[0].action).toBe('Supplier put on hold');
    expect(store.entries()[0].severity).toBe('warning');

    procurement.cancelOrder('po-04', 'Supplier out of stock');
    expect(store.entries()[0].action).toBe('Purchase order cancelled');
    expect(store.entries()[0].category).toBe('finance');
  });
});
