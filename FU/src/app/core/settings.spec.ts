import { TestBed } from '@angular/core/testing';
import { BackupService } from './backup';
import { BillingStore } from './billing';
import { ORG_STORAGE_KEY, SettingsStore, roundToMode } from './settings';

describe('organization settings', () => {
  let store: SettingsStore;

  const isoIn = (days: number): string => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    store = TestBed.inject(SettingsStore);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('seeds pharmacy identity, VAT and document numbering', () => {
    expect(store.pharmacy().tradingName).toBe('FFS');
    expect(store.finance().vatRate).toBe(15);
    expect(store.nextInvoiceNumber()).toBe('INV-2026-0435');
    expect(store.nextReceiptNumber()).toBe('RCT-2026-1208');
  });

  it('formats document numbers with a separator and zero padding', () => {
    expect(store.documentNumber('INV-2026', 7)).toBe('INV-2026-0007');
    expect(store.documentNumber('RCT-2026/', 1208)).toBe('RCT-2026/1208');
  });

  it('increments the invoice counter when a number is issued', () => {
    expect(store.takeInvoiceNumber()).toBe('INV-2026-0435');
    expect(store.nextInvoiceNumber()).toBe('INV-2026-0436');
  });

  it('increments the receipt counter when a number is issued', () => {
    expect(store.takeReceiptNumber()).toBe('RCT-2026-1208');
    expect(store.nextReceiptNumber()).toBe('RCT-2026-1209');
  });

  it('rounds money with every configured mode', () => {
    expect(roundToMode(12.344, 'none')).toBe(12.34);
    expect(roundToMode(12.34, '0.05')).toBe(12.35);
    expect(roundToMode(12.34, '0.10')).toBe(12.3);
    expect(roundToMode(12.34, '0.50')).toBe(12.5);
    expect(roundToMode(12.34, '1')).toBe(12);
    expect(roundToMode(12.51, '1')).toBe(13);
  });

  it('derives licence status from the expiry date', () => {
    store.updatePharmacy({ licenseExpiresAt: isoIn(200) });
    expect(store.licenseStatus()).toBe('valid');

    store.updatePharmacy({ licenseExpiresAt: isoIn(30) });
    expect(store.licenseStatus()).toBe('expiring');

    store.updatePharmacy({ licenseExpiresAt: isoIn(-1) });
    expect(store.licenseStatus()).toBe('expired');
  });

  it('persists and rehydrates organization settings', () => {
    store.updateFinance({ vatRate: 12.5, invoicePrefix: 'TAX-' });
    store.recordBackup('2026-11-19T08:00:00.000Z');
    expect(localStorage.getItem(ORG_STORAGE_KEY)).toContain('TAX-');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const reopened = TestBed.inject(SettingsStore);

    expect(reopened.finance().vatRate).toBe(12.5);
    expect(reopened.finance().invoicePrefix).toBe('TAX-');
    expect(reopened.lastBackupAt()).toBe('2026-11-19T08:00:00.000Z');
  });

  it('applies configured numbering, VAT and rounding to new invoices', () => {
    const billing = TestBed.inject(BillingStore);
    const medicine = billing.inventory.medicines().find((item) => item.unitPrice > 0);
    expect(medicine).toBeTruthy();

    store.updateFinance({
      invoicePrefix: 'BILL-2027-',
      invoiceNext: 88,
      vatRate: 10,
      rounding: '0.50'
    });

    const invoice = billing.addInvoice({
      customerId: '',
      walkInName: 'Settings check',
      payerId: '',
      policyId: '',
      onAccount: false,
      lines: [{ medicineId: medicine!.id, qty: 3 }],
      note: '',
    });

    expect(invoice?.number).toBe('BILL-2027-0088');
    expect(invoice?.taxRate).toBe(10);
    expect(invoice?.tax).toBe(store.taxOn(invoice!.subtotal));
    expect(invoice?.patientDue).toBe(
      roundToMode(invoice!.subtotal + invoice!.tax, '0.50')
    );
    expect(store.nextInvoiceNumber()).toBe('BILL-2027-0089');
  });

  it('numbers new payments from the configured receipt series', () => {
    const billing = TestBed.inject(BillingStore);
    const medicine = billing.inventory.medicines().find((item) => item.unitPrice > 0)!;

    store.updateFinance({ receiptPrefix: 'RCP-2027-', receiptNext: 700 });

    const invoice = billing.addInvoice({
      customerId: '',
      walkInName: 'Receipt check',
      payerId: '',
      policyId: '',
      onAccount: false,
      lines: [{ medicineId: medicine.id, qty: 5 }],
      note: '',
    })!;

    const payment = billing.recordInvoicePayment(invoice.id, {
      amount: Math.min(10, Math.floor(invoice.patientDue)),
      method: 'Cash',
      note: ''
    });

    expect(payment?.number).toBe('RCP-2027-0700');
    expect(store.nextReceiptNumber()).toBe('RCP-2027-0701');
  });
});

describe('BackupService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('groups every workspace store into the export', () => {
    const backup = TestBed.inject(BackupService);
    const summary = backup.summary();

    expect(summary.map((group) => group.label)).toEqual([
      'Inventory',
      'Branches',
      'Procurement',
      'Billing',
      'Finance',
      'Dispensing',
      'Staff',
    ]);
    expect(backup.sections().length).toBeGreaterThan(20);
    expect(backup.sections().map((section) => section.label)).toEqual(
      expect.arrayContaining(['Expenses', 'Supplier payments', 'Day closes'])
    );
    expect(backup.totalRecords()).toBe(summary.reduce((total, group) => total + group.count, 0));
  });
});
