import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AuditStore } from './audit';
import { AuthStore } from './auth';
import { BillingStore } from './billing';
import { DayCloseStore, addDays, dateKey } from './day-close';
import { DispensingStore } from './dispensing';
import { signInAs } from './testing/sign-in';

const CLOSE_STORAGE_KEY = 'ap-day-closes';

describe('daily financial close', () => {
  let store: DayCloseStore;
  let billing: BillingStore;
  let dispensing: DispensingStore;
  let audit: AuditStore;
  let auth: AuthStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    store = TestBed.inject(DayCloseStore);
    billing = TestBed.inject(BillingStore);
    dispensing = TestBed.inject(DispensingStore);
    audit = TestBed.inject(AuditStore);
    auth = TestBed.inject(AuthStore);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  const sum = (values: number[]): number =>
    values.reduce((total, value) => total + value, 0);

  it('seeds an opening Z-report and keys dates in local time', () => {
    const yesterday = dateKey(addDays(store.todayKey(), -1));

    expect(store.todayKey()).toBe(dateKey(new Date()));
    expect(store.closes()).toHaveLength(1);
    expect(store.closeFor(yesterday)?.zNumber).toBe(`Z-${yesterday.slice(0, 4)}-0001`);
    expect(store.isClosed(yesterday)).toBe(true);
    expect(store.isClosed(store.todayKey())).toBe(false);

    expect(dateKey('2026-03-05T23:30:00')).toBe('2026-03-05');
    expect(addDays('2026-03-05', 0).slice(0, 10)).toBe('2026-03-05');
    expect(addDays('2026-03-05', 30).slice(0, 10)).toBe('2026-04-04');
    expect(dateKey(addDays('2026-03-05', 30))).toBe('2026-04-04');
  });

  it('builds the Z-report snapshot from invoices, payments, returns and the drawer', () => {
    const today = store.todayKey();
    const snapshot = store.snapshot(today);

    const invoices = billing
      .invoices()
      .filter((invoice) => dateKey(invoice.issuedAt) === today);
    expect(snapshot.invoiceCount).toBe(invoices.length);
    expect(snapshot.salesTotal).toBeCloseTo(
      sum(invoices.map((invoice) => invoice.subtotal)),
      2
    );

    const payments = billing
      .payments()
      .filter((payment) => dateKey(payment.receivedAt) === today);
    expect(snapshot.collectedTotal).toBeCloseTo(
      sum(payments.map((payment) => payment.amount)),
      2
    );
    expect(snapshot.collectedTotal).toBeCloseTo(
      snapshot.collectedCash +
        snapshot.collectedCard +
        snapshot.collectedMobile +
        snapshot.collectedBank +
        snapshot.collectedInsurance,
      2
    );

    const returns = dispensing
      .returns()
      .filter((item) => dateKey(item.loggedAt) === today);
    expect(snapshot.refundCount).toBe(returns.length);
    expect(snapshot.refundsTotal).toBeCloseTo(
      sum(returns.map((item) => item.refund)),
      2
    );

    expect(snapshot.shiftCount).toBe(4);
    expect(snapshot.drawerOpening).toBeCloseTo(1900, 2);
    expect(snapshot.drawerExpected).toBeCloseTo(15440, 2);
    expect(snapshot.drawerCounted).toBeCloseTo(15395, 2);
    expect(snapshot.drawerVariance).toBeCloseTo(-45, 2);
    expect(snapshot.openShiftCount).toBe(2);
    expect(snapshot.netCash).toBeCloseTo(14010 - snapshot.refundsCash - 470, 2);
  });

  it('uses a counted-cash override and a 20 birr drawer tolerance', () => {
    const today = store.todayKey();

    expect(store.snapshot(today, 15440).drawerVariance).toBeCloseTo(0, 2);
    expect(store.snapshot(today, 15460).drawerVariance).toBeCloseTo(20, 2);
    expect(store.withinTolerance(20)).toBe(true);
    expect(store.withinTolerance(-21)).toBe(false);
  });

  it('reports open, balanced and variance drawer lines', () => {
    const lines = store.drawerLines(store.todayKey());

    expect(lines.length).toBeGreaterThanOrEqual(3);
    expect(lines.some((line) => line.status === 'Open')).toBe(true);
    expect(lines.some((line) => line.status === 'Balanced')).toBe(true);
    expect(lines.some((line) => line.status === 'Variance')).toBe(true);
    expect(lines.every((line) => line.status === 'Open' || line.variance !== null)).toBe(true);
  });

  it('records a cash expense, folds it into the Z-report and audits it', () => {
    signInAs('Super Admin');
    expect(auth.isAuthenticated()).toBe(true);
    const today = store.todayKey();
    const before = store.snapshot(today);

    const expense = store.recordExpense({
      date: today,
      category: 'Supplies',
      vendor: '  Kality paper  ',
      description: 'Thermal receipt rolls',
      amount: 75.5,
      method: 'Cash',
      reference: 'CHK-0455',
      note: ''
    });

    expect(expense?.number).toBe('EXP-2026-0115');
    expect(expense?.vendor).toBe('Kality paper');
    expect(expense?.recordedBy).toBe('Yitayew A.');
    expect(store.expensesOn(today).some((item) => item.id === expense?.id)).toBe(true);

    const after = store.snapshot(today);
    expect(after.expensesTotal).toBeCloseTo(before.expensesTotal + 75.5, 2);
    expect(after.expensesCash).toBeCloseTo(before.expensesCash + 75.5, 2);
    expect(after.netCash).toBeCloseTo(before.netCash - 75.5, 2);

    expect(audit.entries()[0].action).toBe('Expense recorded');
    expect(audit.entries()[0].category).toBe('finance');
    expect(audit.entries()[0].reference).toBe('EXP-2026-0115');
  });

  it('rejects an expense without a vendor or a positive amount', () => {
    const before = store.expenses().length;

    expect(
      store.recordExpense({
        date: store.todayKey(),
        category: 'Other',
        vendor: '   ',
        description: '',
        amount: 100,
        method: 'Cash',
        reference: '',
        note: ''
      })
    ).toBeUndefined();
    expect(
      store.recordExpense({
        date: store.todayKey(),
        category: 'Other',
        vendor: 'Landlord',
        description: '',
        amount: 0,
        method: 'Cash',
        reference: '',
        note: ''
      })
    ).toBeUndefined();
    expect(store.expenses()).toHaveLength(before);
  });

  it('settles supplier receipts FIFO and reduces the balance when paid', () => {
    signInAs('Super Admin');
    expect(store.supplierLedger().length).toBeGreaterThan(0);

    const row = store.supplierLedger().find((item) => item.balance > 0);
    expect(row).toBeDefined();
    if (!row) return;

    for (let index = 0; index < row.receipts.length; index += 1) {
      if (row.receipts[index].outstanding > 0) {
        for (const later of row.receipts.slice(index + 1)) {
          expect(later.settled).toBe(0);
        }
      }
    }

    const before = row.balance;
    const amount = Math.min(5000, before);
    const payment = store.recordSupplierPayment(row.supplier.id, {
      amount,
      method: 'Bank transfer',
      reference: 'TT-99001',
      note: ''
    });

    expect(payment?.number).toBe('SPY-2026-0047');
    expect(payment?.recordedBy).toBe('Yitayew A.');
    const after = store.supplierLedger().find((item) => item.supplier.id === row.supplier.id);
    expect(after?.balance).toBeCloseTo(before - amount, 2);
    expect(store.paymentsFor(row.supplier.id)[0].id).toBe(payment?.id);
    expect(audit.entries()[0].action).toBe('Supplier payment recorded');
    expect(audit.entries()[0].category).toBe('finance');

    expect(
      store.recordSupplierPayment(row.supplier.id, {
        amount: 0,
        method: 'Cheque',
        reference: '',
        note: ''
      })
    ).toBeUndefined();
    expect(
      store.recordSupplierPayment('missing-supplier', {
        amount: 100,
        method: 'Cheque',
        reference: '',
        note: ''
      })
    ).toBeUndefined();
  });

  it('closes a business day, persists it and reopens it with an audit trail', () => {
    signInAs('Super Admin');
    const today = store.todayKey();
    const closesBefore = store.closes().length;

    const close = store.closeDay(today, 15440, 'Evening shift handover');
    expect(close).toBeDefined();
    if (!close) return;

    expect(close.zNumber).toMatch(/^Z-\d{4}-\d{4}$/);
    expect(close.snapshot.drawerVariance).toBeCloseTo(0, 2);
    expect(close.closedBy).toBe('Yitayew A.');
    expect(store.isClosed(today)).toBe(true);
    expect(store.closes()).toHaveLength(closesBefore + 1);
    expect(store.closeDay(today, 15440, 'Duplicate close')).toBeUndefined();
    expect(audit.entries()[0].action).toBe('Business day closed');
    expect(audit.entries()[0].category).toBe('finance');

    const persisted = JSON.parse(
      localStorage.getItem(CLOSE_STORAGE_KEY) ?? '[]'
    ) as Array<{ date: string; zNumber: string }>;
    expect(persisted.some((item) => item.date === today)).toBe(true);

    expect(store.reopenDay(today, 'Late supplier invoice missing')).toBe(true);
    expect(store.isClosed(today)).toBe(false);
    expect(store.closeFor(today)?.reopenedBy).toBe('Yitayew A.');
    expect(store.closeFor(today)?.reopenReason).toBe('Late supplier invoice missing');
    expect(store.reopenDay(today, 'Again')).toBe(false);
    expect(audit.entries()[0].action).toBe('Business day reopened');

    expect(store.closeDay(today, 15440, 'Reclosed after correction')).toBeDefined();
    expect(store.isClosed(today)).toBe(true);
  });

  it('restores persisted closes on a fresh store', () => {
    signInAs('Super Admin');
    const today = store.todayKey();
    store.closeDay(today, 15440, 'Persisted close');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    const restored = TestBed.inject(DayCloseStore);
    const close = restored.closeFor(today);
    expect(close?.notes).toBe('Persisted close');
    expect(close?.snapshot.drawerVariance).toBeCloseTo(0, 2);
    expect(restored.isClosed(today)).toBe(true);
  });
});
