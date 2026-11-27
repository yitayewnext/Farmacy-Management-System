import { TestBed } from '@angular/core/testing';
import { DispensingStore } from './dispensing';
import { SettingsStore } from './settings';

describe('dispensing pricing', () => {
  let store: DispensingStore;
  let settings: SettingsStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    store = TestBed.inject(DispensingStore);
    settings = TestBed.inject(SettingsStore);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('applies the configured VAT and receipt numbering to a dispense', () => {
    settings.updateFinance({ vatRate: 5, receiptPrefix: 'RCP-2027-', receiptNext: 42 });

    const record = store.dispense('rxp-01', 'Yitayew A.');
    expect(record).toBeTruthy();

    const subtotal = record!.lines.reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
    expect(record!.subtotal).toBeCloseTo(subtotal, 2);
    expect(record!.taxRate).toBe(5);
    expect(record!.tax).toBe(settings.taxOn(record!.subtotal));
    expect(record!.total).toBeCloseTo(record!.subtotal + record!.tax, 2);
    expect(record!.receiptNumber).toBe('RCP-2027-0042');
    expect(settings.nextReceiptNumber()).toBe('RCP-2027-0043');
  });

  it('edits a patient without changing the patient code or history link', () => {
    const patient = store.patientById('pat-01')!;
    const beforePrescriptions = store.prescriptions().filter(
      (rx) => rx.patientId === patient.id
    ).length;

    const updated = store.updatePatient(patient.id, {
      name: 'Meron Alemu Bekele',
      age: 35,
      sex: 'Female',
      phone: '+251 911 234 999',
      allergies: 'Penicillin, Latex',
      conditions: 'Hypertension',
      notes: 'Prefers morning appointments.'
    });

    expect(updated?.id).toBe(patient.id);
    expect(updated?.code).toBe(patient.code);
    expect(updated?.allergies).toEqual(['Penicillin', 'Latex']);
    expect(store.patientById(patient.id)?.name).toBe('Meron Alemu Bekele');
    expect(
      store.prescriptions().filter((rx) => rx.patientId === patient.id)
    ).toHaveLength(beforePrescriptions);
    expect(
      store.updatePatient('missing', {
        name: 'Ghost',
        age: 30,
        sex: 'Female',
        phone: '+251 900 000 000',
        allergies: '',
        conditions: '',
        notes: ''
      })
    ).toBeUndefined();
  });

  it('refunds the VAT charged on a taxed dispense and none on a legacy untaxed one', () => {
    const taxed = store.dispense('rxp-01', 'Yitayew A.')!;
    const line = taxed.lines[0];
    const quote = store.refundQuote(1, line.unitPrice, taxed.taxRate);

    const returned = store.logReturn({
      patientId: taxed.patientId,
      medicineId: line.medicineId,
      batchId: line.batchId,
      batchNo: line.batchNo,
      qty: 1,
      reason: 'Customer changed mind',
      disposition: 'Restock',
      refundMethod: 'Cash',
      note: ''
    });

    expect(returned?.taxRate).toBe(15);
    expect(returned?.tax).toBe(quote.tax);
    expect(returned?.refund).toBe(quote.total);
    expect(returned!.refund).toBeGreaterThan(line.unitPrice);

    const legacy = store.logReturn({
      patientId: 'pat-06',
      medicineId: 'med-15',
      batchId: 'bat-20',
      batchNo: 'MOR-2504',
      qty: 1,
      reason: 'Adverse reaction',
      disposition: 'Quarantine',
      refundMethod: 'Cash',
      note: ''
    });

    expect(legacy?.tax).toBe(0);
    expect(legacy?.refund).toBeCloseTo(38.5, 2);
  });
});
