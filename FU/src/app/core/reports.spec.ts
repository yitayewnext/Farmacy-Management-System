import { TestBed } from '@angular/core/testing';
import { BillingStore } from './billing';
import { DispensingStore } from './dispensing';
import { ReportsStore, rangeForDates } from './reports';

const MS_DAY = 86_400_000;

function isoDay(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

describe('canonical sales ledger', () => {
  let reports: ReportsStore;
  let billing: BillingStore;
  let dispensing: DispensingStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    reports = TestBed.inject(ReportsStore);
    billing = TestBed.inject(BillingStore);
    dispensing = TestBed.inject(DispensingStore);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('derives every ledger line from an issued invoice', () => {
    const invoiceLines = billing.invoices().flatMap((invoice) => invoice.lines);

    expect(reports.salesLedger()).toHaveLength(invoiceLines.length);
    expect(
      reports.salesLedger().every((line) => line.reference.startsWith('INV-'))
    ).toBe(true);
    expect(reports.salesFor('med-17', 'all')).toEqual([]);
  });

  it('counts revenue once, matching the invoice books', () => {
    const invoiceRevenue = billing
      .invoices()
      .flatMap((invoice) => invoice.lines)
      .reduce((total, line) => total + line.qty * line.unitPrice, 0);
    const dispensedValue = dispensing
      .dispenses()
      .reduce((total, record) => total + record.total, 0);

    expect(dispensedValue).toBeGreaterThan(0);
    expect(reports.totals(reports.salesWithin('all')).revenue).toBeCloseTo(invoiceRevenue);
  });

  it('uses invoiced units for movement instead of dispensed + invoiced', () => {
    const invoiced = billing
      .invoices()
      .flatMap((invoice) => invoice.lines)
      .filter((line) => line.medicineId === 'med-16')
      .reduce((total, line) => total + line.qty, 0);
    const dispensed = dispensing
      .dispenses()
      .flatMap((record) => record.lines)
      .filter((line) => line.medicineId === 'med-16')
      .reduce((total, line) => total + line.qty, 0);

    const row = reports.movement(90).find((item) => item.medicine.id === 'med-16');

    expect(invoiced).toBe(50);
    expect(dispensed).toBe(30);
    expect(row?.units).toBe(invoiced);
  });

  it('removes a voided invoice from the ledger and revenue totals', () => {
    const baseline = reports.totals(reports.salesWithin('all'));

    const invoice = billing.addInvoice({
      customerId: '',
      walkInName: 'Void check',
      payerId: '',
      policyId: '',
      onAccount: false,
      lines: [{ medicineId: 'med-01', qty: 5 }],
      note: ''
    })!;

    expect(
      reports.salesLedger().filter((line) => line.reference === invoice.number)
    ).toHaveLength(1);

    expect(billing.voidInvoice(invoice.id, 'Entry error')).toBeTruthy();

    expect(
      reports.salesLedger().filter((line) => line.reference === invoice.number)
    ).toHaveLength(0);
    expect(reports.totals(reports.salesWithin('all')).revenue).toBeCloseTo(baseline.revenue);
    expect(reports.totals(reports.salesWithin('all')).units).toBe(baseline.units);
  });

  it('adds a new invoice line to the ledger exactly once', () => {
    const before = reports.totals(reports.salesWithin('all'));

    const invoice = billing.addInvoice({
      customerId: '',
      walkInName: 'Ledger check',
      payerId: '',
      policyId: '',
      onAccount: false,
      lines: [{ medicineId: 'med-01', qty: 5 }],
      note: ''
    });

    expect(invoice).toBeTruthy();
    const after = reports.totals(reports.salesWithin('all'));
    expect(after.revenue - before.revenue).toBeCloseTo(5 * 4.2);
    expect(after.units - before.units).toBe(5);
    expect(
      reports.salesLedger().filter((line) => line.reference === invoice!.number)
    ).toHaveLength(1);
  });

  it('builds an inclusive custom range and rejects inverted dates', () => {
    const range = rangeForDates('2026-11-01', '2026-11-10');

    expect(range).not.toBeNull();
    expect(range?.days).toBe(10);
    expect(range?.start).toBe(Date.parse('2026-11-01T00:00:00'));
    expect(range?.end).toBe(Date.parse('2026-11-10T23:59:59.999'));
    expect(rangeForDates('2026-11-10', '2026-11-01')).toBeNull();
    expect(rangeForDates('', '2026-11-10')).toBeNull();
  });

  it('limits sales and movement to the custom date window', () => {
    const sourced = reports.salesLedger()[0];
    const sourcedAt = new Date(Date.parse(sourced.at));
    const day = isoDay(sourcedAt);
    const sameDay = rangeForDates(day, day)!;
    const previousDay = isoDay(new Date(sourcedAt.getTime() - MS_DAY));
    const beforeDay = rangeForDates(previousDay, previousDay)!;

    expect(
      reports.salesIn(sameDay).some((line) => line.reference === sourced.reference)
    ).toBe(true);
    expect(
      reports.salesIn(beforeDay).some((line) => line.reference === sourced.reference)
    ).toBe(false);

    const row = reports
      .movementIn(sameDay)
      .find((item) => item.medicine.id === sourced.medicineId);
    expect(row?.units).toBeGreaterThan(0);
    expect(row?.velocity).toBeCloseTo((row?.units ?? 0) / sameDay.days);
  });
});
