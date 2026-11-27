import { Injectable, computed, inject, signal } from '@angular/core';
import { BillingStore } from './billing';
import { DispensingStore } from './dispensing';
import { StaffStore } from './staff';
import { ProcurementStore, Supplier } from './procurement';
import { AuthStore } from './auth';
import { AuditStore } from './audit';
import { daysUntil, formatDate, isoDaysFromNow, loggedAt } from './inventory';

const DAY_CLOSE_STORAGE_KEY = 'ap-day-closes';
const DRAWER_TOLERANCE = 20;

export type ExpenseCategory =
  | 'Rent'
  | 'Utilities'
  | 'Salaries'
  | 'Transport'
  | 'Supplies'
  | 'Maintenance'
  | 'Regulatory'
  | 'Other';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Rent',
  'Utilities',
  'Salaries',
  'Transport',
  'Supplies',
  'Maintenance',
  'Regulatory',
  'Other'
];

export type ExpenseMethod = 'Cash' | 'Bank transfer' | 'Cheque' | 'Telebirr';

export const EXPENSE_METHODS: ExpenseMethod[] = ['Cash', 'Bank transfer', 'Cheque', 'Telebirr'];

export interface Expense {
  id: string;
  number: string;
  date: string;
  category: ExpenseCategory;
  vendor: string;
  description: string;
  amount: number;
  method: ExpenseMethod;
  reference: string;
  recordedBy: string;
  note: string;
}

export interface ExpenseDraft {
  date: string;
  category: ExpenseCategory;
  vendor: string;
  description: string;
  amount: number;
  method: ExpenseMethod;
  reference: string;
  note: string;
}

export type SupplierPaymentMethod = 'Bank transfer' | 'Cheque' | 'Telebirr';

export const SUPPLIER_PAYMENT_METHODS: SupplierPaymentMethod[] = [
  'Bank transfer',
  'Cheque',
  'Telebirr'
];

export interface SupplierPayment {
  id: string;
  number: string;
  supplierId: string;
  amount: number;
  method: SupplierPaymentMethod;
  paidAt: string;
  reference: string;
  note: string;
  recordedBy: string;
}

export interface SupplierPaymentDraft {
  amount: number;
  method: SupplierPaymentMethod;
  reference: string;
  note: string;
}

export interface DrawerLine {
  shiftId: string;
  number: string;
  branch: string;
  staff: string;
  openedAt: string;
  closedAt: string | null;
  openingFloat: number;
  cashSales: number;
  cardSales: number;
  mobileSales: number;
  payouts: number;
  expected: number;
  counted: number | null;
  variance: number | null;
  status: 'Open' | 'Balanced' | 'Variance';
}

export interface DayCloseSnapshot {
  invoiceCount: number;
  salesTotal: number;
  collectedTotal: number;
  collectedCash: number;
  collectedCard: number;
  collectedMobile: number;
  collectedBank: number;
  collectedInsurance: number;
  refundCount: number;
  refundsTotal: number;
  refundsCash: number;
  claimsCount: number;
  claimsClaimed: number;
  claimsApproved: number;
  expenseCount: number;
  expensesTotal: number;
  expensesCash: number;
  supplierPaymentCount: number;
  supplierPaymentsTotal: number;
  shiftCount: number;
  openShiftCount: number;
  drawerOpening: number;
  drawerCashSales: number;
  drawerCardSales: number;
  drawerMobileSales: number;
  drawerPayouts: number;
  drawerExpected: number;
  drawerCounted: number;
  drawerVariance: number;
  netCash: number;
}

export interface DayClose {
  id: string;
  zNumber: string;
  date: string;
  closedAt: string;
  closedBy: string;
  snapshot: DayCloseSnapshot;
  notes: string;
  reopenedAt: string | null;
  reopenedBy: string | null;
  reopenReason: string;
}

export interface PayableReceipt {
  receiptId: string;
  number: string;
  receivedAt: string;
  amount: number;
  settled: number;
  outstanding: number;
  dueAt: string;
  overdueDays: number;
}

export interface SupplierLedgerRow {
  supplier: Supplier;
  received: number;
  credits: number;
  paid: number;
  balance: number;
  receipts: PayableReceipt[];
  overdueAmount: number;
  dueSoonAmount: number;
  nextDueAt: string | null;
  openReceipts: number;
}

const TERM_DAYS: Record<string, number> = {
  'Advance payment': 0,
  'Cash on delivery': 0,
  'Net 15': 15,
  'Net 30': 30,
  'Net 45': 45
};

const EXPENSES: Expense[] = [
  {
    id: 'exp-01',
    number: 'EXP-2026-0114',
    date: loggedAt(0),
    category: 'Transport',
    vendor: 'Bole courier run',
    description: 'Fuel and delivery for the mid-day branch run.',
    amount: 150,
    method: 'Cash',
    reference: 'TRP-0091',
    recordedBy: 'Yitayew A.',
    note: ''
  },
  {
    id: 'exp-02',
    number: 'EXP-2026-0113',
    date: loggedAt(0),
    category: 'Supplies',
    vendor: 'Janitorial restock',
    description: 'Cleaning supplies for the dispensing counter.',
    amount: 320,
    method: 'Cash',
    reference: 'SUP-0452',
    recordedBy: 'Hanna T.',
    note: ''
  },
  {
    id: 'exp-03',
    number: 'EXP-2026-0112',
    date: loggedAt(1),
    category: 'Utilities',
    vendor: 'Generator diesel',
    description: 'Monthly generator fuel top-up for cold-chain backup.',
    amount: 1850,
    method: 'Bank transfer',
    reference: 'UTL-1187',
    recordedBy: 'Tewodros Kebede',
    note: 'Backup power test logged with the store room.'
  },
  {
    id: 'exp-04',
    number: 'EXP-2026-0111',
    date: loggedAt(2),
    category: 'Regulatory',
    vendor: 'Waste disposal service',
    description: 'Pharmaceutical waste collection and incineration fee.',
    amount: 900,
    method: 'Bank transfer',
    reference: 'REG-0231',
    recordedBy: 'Selamawit Girma',
    note: ''
  },
  {
    id: 'exp-05',
    number: 'EXP-2026-0110',
    date: loggedAt(3),
    category: 'Transport',
    vendor: 'Staff transport allowance',
    description: 'Evening shift transport for dispensing staff.',
    amount: 2400,
    method: 'Cash',
    reference: 'TRP-0089',
    recordedBy: 'Yitayew A.',
    note: ''
  },
  {
    id: 'exp-06',
    number: 'EXP-2026-0109',
    date: loggedAt(5),
    category: 'Maintenance',
    vendor: 'Cold-chain maintenance',
    description: 'Quarterly servicing of vaccine refrigerators.',
    amount: 3600,
    method: 'Bank transfer',
    reference: 'MNT-0074',
    recordedBy: 'Tewodros Kebede',
    note: ''
  },
  {
    id: 'exp-07',
    number: 'EXP-2026-0108',
    date: loggedAt(7),
    category: 'Utilities',
    vendor: 'Water utility bill',
    description: 'Quarterly water and sanitation bill.',
    amount: 1250,
    method: 'Bank transfer',
    reference: 'UTL-1180',
    recordedBy: 'Yitayew A.',
    note: ''
  },
  {
    id: 'exp-08',
    number: 'EXP-2026-0107',
    date: loggedAt(9),
    category: 'Supplies',
    vendor: 'Receipt paper rolls',
    description: 'Thermal paper and POS consumables.',
    amount: 480,
    method: 'Cash',
    reference: 'SUP-0447',
    recordedBy: 'Hanna T.',
    note: ''
  },
  {
    id: 'exp-09',
    number: 'EXP-2026-0106',
    date: loggedAt(12),
    category: 'Regulatory',
    vendor: 'EFDA licence inspection',
    description: 'Annual premises inspection fee.',
    amount: 2000,
    method: 'Cheque',
    reference: 'REG-0228',
    recordedBy: 'Selamawit Girma',
    note: ''
  },
  {
    id: 'exp-10',
    number: 'EXP-2026-0105',
    date: loggedAt(14),
    category: 'Rent',
    vendor: 'Bole shop rent',
    description: 'Monthly rent for the Bole dispensing premises.',
    amount: 45000,
    method: 'Bank transfer',
    reference: 'RNT-2026-11',
    recordedBy: 'Yitayew A.',
    note: ''
  }
];

const SUPPLIER_PAYMENTS: SupplierPayment[] = [
  {
    id: 'spy-01',
    number: 'SPY-2026-0046',
    supplierId: 'sup-01',
    amount: 40000,
    method: 'Bank transfer',
    paidAt: loggedAt(2),
    reference: 'TT-88240',
    note: 'Part settlement of GRN-2026-0034.',
    recordedBy: 'Yitayew A.'
  },
  {
    id: 'spy-02',
    number: 'SPY-2026-0045',
    supplierId: 'sup-02',
    amount: 25000,
    method: 'Bank transfer',
    paidAt: loggedAt(6),
    reference: 'TT-88192',
    note: '',
    recordedBy: 'Yitayew A.'
  },
  {
    id: 'spy-03',
    number: 'SPY-2026-0044',
    supplierId: 'sup-03',
    amount: 12000,
    method: 'Cheque',
    paidAt: loggedAt(10),
    reference: 'CHQ-1042',
    note: '',
    recordedBy: 'Selamawit Girma'
  },
  {
    id: 'spy-04',
    number: 'SPY-2026-0043',
    supplierId: 'sup-01',
    amount: 18000,
    method: 'Bank transfer',
    paidAt: loggedAt(12),
    reference: 'TT-88110',
    note: '',
    recordedBy: 'Yitayew A.'
  },
  {
    id: 'spy-05',
    number: 'SPY-2026-0042',
    supplierId: 'sup-04',
    amount: 9000,
    method: 'Telebirr',
    paidAt: loggedAt(1),
    reference: 'TB-77120',
    note: '',
    recordedBy: 'Tewodros Kebede'
  }
];

@Injectable({ providedIn: 'root' })
export class DayCloseStore {
  private readonly billing = inject(BillingStore);
  private readonly dispensing = inject(DispensingStore);
  private readonly staff = inject(StaffStore);
  private readonly procurement = inject(ProcurementStore);
  private readonly auth = inject(AuthStore);
  private readonly audit = inject(AuditStore);

  private nextExpenseId = EXPENSES.length + 1;
  private nextExpenseNumber = 115;
  private nextSupplierPaymentId = SUPPLIER_PAYMENTS.length + 1;
  private nextSupplierPaymentNumber = 47;
  private nextCloseId = 1;

  readonly expenses = signal<Expense[]>(EXPENSES);
  readonly supplierPayments = signal<SupplierPayment[]>(SUPPLIER_PAYMENTS);
  private readonly closesState = signal<DayClose[]>(loadCloses() ?? []);

  readonly closes = this.closesState.asReadonly();
  readonly payableTotal = computed(() =>
    this.supplierLedger().reduce((total, row) => total + row.balance, 0)
  );
  readonly overduePayableTotal = computed(() =>
    this.supplierLedger().reduce((total, row) => total + row.overdueAmount, 0)
  );

  constructor() {
    const stored = loadCloses();
    if (stored === null) {
      const yesterday = isoDaysFromNow(-1);
      const snapshot = this.snapshot(yesterday);
      this.closesState.set([
        {
          id: 'z-01',
          zNumber: zNumber(yesterday, 1),
          date: yesterday,
          closedAt: new Date(`${yesterday}T18:40:00`).toISOString(),
          closedBy: 'Yitayew A.',
          snapshot,
          notes: 'Closed with the evening shift handover.',
          reopenedAt: null,
          reopenedBy: null,
          reopenReason: ''
        }
      ]);
      this.nextCloseId = 2;
    } else {
      this.nextCloseId = stored.length + 1;
    }
  }

  todayKey(): string {
    return dateKey(new Date());
  }

  expensesOn(date: string): Expense[] {
    return this.expenses().filter((expense) => dateKey(expense.date) === date);
  }

  supplierPaymentsOn(date: string): SupplierPayment[] {
    return this.supplierPayments().filter(
      (payment) => dateKey(payment.paidAt) === date
    );
  }

  closeFor(date: string): DayClose | undefined {
    return this.closes().find((close) => close.date === date);
  }

  isClosed(date: string): boolean {
    const close = this.closeFor(date);
    return !!close && !close.reopenedAt;
  }

  snapshot(date: string, countedOverride?: number): DayCloseSnapshot {
    const invoices = this.billing
      .invoices()
      .filter((invoice) => !invoice.voidedAt && dateKey(invoice.issuedAt) === date);
    const payments = this.billing
      .payments()
      .filter((payment) => dateKey(payment.receivedAt) === date);
    const claims = this.billing
      .claims()
      .filter((claim) => dateKey(claim.submittedAt ?? claim.createdAt) === date);
    const returns = this.dispensing
      .returns()
      .filter((item) => dateKey(item.loggedAt) === date);
    const expenses = this.expensesOn(date);
    const supplierPayments = this.supplierPaymentsOn(date);

    const drawers = this.drawerLines(date);
    const drawerOpening = sum(drawers.map((line) => line.openingFloat));
    const drawerCashSales = sum(drawers.map((line) => line.cashSales));
    const drawerCardSales = sum(drawers.map((line) => line.cardSales));
    const drawerMobileSales = sum(drawers.map((line) => line.mobileSales));
    const drawerPayouts = sum(drawers.map((line) => line.payouts));
    const drawerExpected = sum(drawers.map((line) => line.expected));
    const drawerCounted =
      countedOverride ?? sum(drawers.map((line) => line.counted ?? line.expected));
    const refundsCash = sum(
      returns.filter((item) => item.refundMethod === 'Cash').map((item) => item.refund)
    );
    const expensesCash = sum(
      expenses.filter((expense) => expense.method === 'Cash').map((expense) => expense.amount)
    );

    return {
      invoiceCount: invoices.length,
      salesTotal: sum(invoices.map((invoice) => invoice.subtotal)),
      collectedTotal: sum(payments.map((payment) => payment.amount)),
      collectedCash: sum(
        payments.filter((payment) => payment.method === 'Cash').map((payment) => payment.amount)
      ),
      collectedCard: sum(
        payments.filter((payment) => payment.method === 'Card').map((payment) => payment.amount)
      ),
      collectedMobile: sum(
        payments
          .filter((payment) => payment.method === 'Mobile money')
          .map((payment) => payment.amount)
      ),
      collectedBank: sum(
        payments
          .filter((payment) => payment.method === 'Bank transfer')
          .map((payment) => payment.amount)
      ),
      collectedInsurance: sum(
        payments
          .filter((payment) => payment.method === 'Insurance settlement')
          .map((payment) => payment.amount)
      ),
      refundCount: returns.length,
      refundsTotal: sum(returns.map((item) => item.refund)),
      refundsCash,
      claimsCount: claims.length,
      claimsClaimed: sum(claims.map((claim) => claim.claimed)),
      claimsApproved: sum(
        claims
          .filter(
            (claim) =>
              claim.status === 'Approved' ||
              claim.status === 'Partially approved' ||
              claim.status === 'Paid'
          )
          .map((claim) => claim.approved)
      ),
      expenseCount: expenses.length,
      expensesTotal: sum(expenses.map((expense) => expense.amount)),
      expensesCash,
      supplierPaymentCount: supplierPayments.length,
      supplierPaymentsTotal: sum(supplierPayments.map((payment) => payment.amount)),
      shiftCount: drawers.length,
      openShiftCount: drawers.filter((line) => line.status === 'Open').length,
      drawerOpening,
      drawerCashSales,
      drawerCardSales,
      drawerMobileSales,
      drawerPayouts,
      drawerExpected,
      drawerCounted,
      drawerVariance: roundMoney(drawerCounted - drawerExpected),
      netCash: roundMoney(drawerCashSales - refundsCash - expensesCash)
    };
  }

  drawerLines(date: string): DrawerLine[] {
    return this.staff
      .shifts()
      .filter(
        (shift) =>
          dateKey(shift.openedAt) === date ||
          (shift.closedAt !== null && dateKey(shift.closedAt) === date)
      )
      .map((shift) => ({
        shiftId: shift.id,
        number: shift.number,
        branch: shift.branch,
        staff: this.staff.staff().find((member) => member.id === shift.staffId)?.name ?? '—',
        openedAt: shift.openedAt,
        closedAt: shift.closedAt,
        openingFloat: shift.openingFloat,
        cashSales: shift.cashSales,
        cardSales: shift.cardSales,
        mobileSales: shift.mobileSales,
        payouts: shift.payouts,
        expected: this.staff.shiftExpected(shift),
        counted: shift.countedCash,
        variance: shift.closedAt ? this.staff.shiftVariance(shift) : null,
        status: this.staff.shiftStatus(shift)
      }))
      .sort((a, b) => a.openedAt.localeCompare(b.openedAt));
  }

  drawerTone(status: DrawerLine['status']): 'success' | 'warning' | 'danger' {
    if (status === 'Balanced') return 'success';
    if (status === 'Open') return 'warning';
    return 'danger';
  }

  withinTolerance(variance: number): boolean {
    return Math.abs(variance) <= DRAWER_TOLERANCE;
  }

  recordExpense(draft: ExpenseDraft): Expense | undefined {
    const amount = Math.round(Number(draft.amount) * 100) / 100;
    const vendor = draft.vendor.trim();
    if (!vendor || !Number.isFinite(amount) || amount <= 0) return undefined;

    const expense: Expense = {
      id: `exp-${this.nextExpenseId++}`,
      number: `EXP-2026-${pad(this.nextExpenseNumber++, 4)}`,
      date: draft.date ? `${draft.date.slice(0, 10)}T10:00:00` : new Date().toISOString(),
      category: draft.category,
      vendor,
      description: draft.description.trim(),
      amount,
      method: draft.method,
      reference: draft.reference.trim(),
      recordedBy: this.auth.currentMember()?.name ?? 'System',
      note: draft.note.trim()
    };

    this.expenses.update((expenses) => [expense, ...expenses]);
    this.audit.log({
      action: 'Expense recorded',
      entity: vendor,
      detail: `${expense.category} expense of ${money(amount)} via ${expense.method}${
        expense.description ? ` — ${expense.description}` : ''
      }.`,
      category: 'finance',
      severity: amount >= 10_000 ? 'warning' : 'info',
      reference: expense.number
    });
    return expense;
  }

  recordSupplierPayment(
    supplierId: string,
    draft: SupplierPaymentDraft
  ): SupplierPayment | undefined {
    const supplier = this.procurement.supplierById(supplierId);
    const amount = Math.round(Number(draft.amount) * 100) / 100;
    if (!supplier || !Number.isFinite(amount) || amount <= 0) return undefined;

    const payment: SupplierPayment = {
      id: `spy-${this.nextSupplierPaymentId++}`,
      number: `SPY-2026-${pad(this.nextSupplierPaymentNumber++, 4)}`,
      supplierId,
      amount,
      method: draft.method,
      paidAt: new Date().toISOString(),
      reference: draft.reference.trim(),
      note: draft.note.trim(),
      recordedBy: this.auth.currentMember()?.name ?? 'System'
    };

    this.supplierPayments.update((payments) => [payment, ...payments]);
    this.audit.log({
      action: 'Supplier payment recorded',
      entity: supplier.name,
      detail: `${money(amount)} paid by ${payment.method}${
        payment.reference ? ` (${payment.reference})` : ''
      }.`,
      category: 'finance',
      severity: 'warning',
      reference: payment.number
    });
    return payment;
  }

  supplierLedger(): SupplierLedgerRow[] {
    return this.procurement
      .suppliers()
      .map((supplier) => {
        const termDays = TERM_DAYS[supplier.terms] ?? 0;
        const receipts = this.procurement
          .receipts()
          .filter((receipt) => receipt.supplierId === supplier.id)
          .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
        const paid = sum(
          this.supplierPayments()
            .filter((payment) => payment.supplierId === supplier.id)
            .map((payment) => payment.amount)
        );
        const credits = sum(
          this.procurement
            .returns()
            .filter(
              (item) => item.supplierId === supplier.id && item.status === 'credited'
            )
            .map((item) => item.qty * item.unitValue)
        );

        let unsettled = paid + credits;
        const rows: PayableReceipt[] = receipts.map((receipt) => {
          const amount = this.procurement.receiptTotal(receipt);
          const settled = Math.min(unsettled, amount);
          unsettled = Math.max(unsettled - settled, 0);
          const outstanding = roundMoney(amount - settled);
          const dueAt = addDays(receipt.receivedAt, termDays);
          const overdueDays =
            outstanding > 0 ? Math.max(0, -daysUntil(dueAt)) : 0;
          return {
            receiptId: receipt.id,
            number: receipt.number,
            receivedAt: receipt.receivedAt,
            amount: roundMoney(amount),
            settled: roundMoney(settled),
            outstanding,
            dueAt,
            overdueDays
          };
        });

        const open = rows.filter((row) => row.outstanding > 0);
        const balance = roundMoney(open.reduce((total, row) => total + row.outstanding, 0));

        return {
          supplier,
          received: roundMoney(rows.reduce((total, row) => total + row.amount, 0)),
          credits: roundMoney(credits),
          paid: roundMoney(paid),
          balance,
          receipts: rows,
          overdueAmount: roundMoney(
            sum(open.filter((row) => row.overdueDays > 0).map((row) => row.outstanding))
          ),
          dueSoonAmount: roundMoney(
            sum(
              open
                .filter((row) => row.overdueDays === 0 && daysUntil(row.dueAt) <= 7)
                .map((row) => row.outstanding)
            )
          ),
          nextDueAt: open[0]?.dueAt ?? null,
          openReceipts: open.length
        };
      })
      .filter((row) => row.received > 0 || row.paid > 0);
  }

  paymentsFor(supplierId: string): SupplierPayment[] {
    return this.supplierPayments()
      .filter((payment) => payment.supplierId === supplierId)
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt));
  }

  closeDay(date: string, countedCash: number, notes: string): DayClose | undefined {
    const existing = this.closeFor(date);
    if (existing && !existing.reopenedAt) return undefined;

    const counted = Math.max(0, Math.round(Number(countedCash) * 100) / 100);
    const snapshot = this.snapshot(date, counted);
    const close: DayClose = {
      id: `z-${pad(this.nextCloseId++, 2)}`,
      zNumber: zNumber(date, this.closes().length + 1),
      date,
      closedAt: new Date().toISOString(),
      closedBy: this.auth.currentMember()?.name ?? 'System',
      snapshot,
      notes: notes.trim(),
      reopenedAt: null,
      reopenedBy: null,
      reopenReason: ''
    };

    this.closesState.update((closes) =>
      [close, ...closes.filter((item) => item.date !== date)].sort((a, b) =>
        b.date.localeCompare(a.date)
      )
    );
    this.persistCloses();

    this.audit.log({
      action: 'Business day closed',
      entity: `Z-report ${close.zNumber}`,
      detail: `${formatDate(date)} closed with ${money(snapshot.salesTotal)} sales and a ${money(
        snapshot.drawerVariance
      )} drawer variance.`,
      category: 'finance',
      severity: this.withinTolerance(snapshot.drawerVariance) ? 'info' : 'warning',
      reference: close.zNumber
    });
    return close;
  }

  reopenDay(date: string, reason: string): boolean {
    const close = this.closeFor(date);
    if (!close || close.reopenedAt) return false;

    const reopenedBy = this.auth.currentMember()?.name ?? 'System';
    this.closesState.update((closes) =>
      closes.map((item) =>
        item.id === close.id
          ? {
              ...item,
              reopenedAt: new Date().toISOString(),
              reopenedBy,
              reopenReason: reason.trim()
            }
          : item
      )
    );
    this.persistCloses();

    this.audit.log({
      action: 'Business day reopened',
      entity: `Z-report ${close.zNumber}`,
      detail: `${formatDate(date)} reopened${reason.trim() ? ` — ${reason.trim()}` : ''}.`,
      category: 'finance',
      severity: 'warning',
      reference: close.zNumber
    });
    return true;
  }

  private persistCloses(): void {
    try {
      localStorage.setItem(DAY_CLOSE_STORAGE_KEY, JSON.stringify(this.closesState()));
    } catch {
      // Storage can be unavailable; the close stays in memory.
    }
  }
}

export function dateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value.slice(0, 10) : '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

export function addDays(iso: string, days: number): string {
  const date = new Date(iso.length > 10 ? iso : `${iso}T00:00:00`);
  date.setDate(date.getDate() + days);
  // Keep the date in local terms: an ISO UTC string would shift a day in
  // positive-offset timezones once consumers slice the first 10 characters.
  return `${date.getFullYear()}-${pad(date.getMonth() + 1, 2)}-${pad(
    date.getDate(),
    2
  )}T00:00:00`;
}

function zNumber(date: string, sequence: number): string {
  return `Z-${date.slice(0, 4)}-${pad(sequence, 4)}`;
}

function money(value: number): string {
  return `Br ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value)}`;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, '0');
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function loadCloses(): DayClose[] | null {
  try {
    const raw = localStorage.getItem(DAY_CLOSE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as DayClose).id === 'string' &&
        typeof (item as DayClose).date === 'string' &&
        typeof (item as DayClose).zNumber === 'string'
    ) as DayClose[];
  } catch {
    return null;
  }
}
