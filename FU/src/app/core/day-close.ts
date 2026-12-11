import { Injectable, computed, inject } from '@angular/core';
import { forkJoin, map } from 'rxjs';
import { ApiClient } from './api/api-client';
import type {
  DayCloseDto, CloseDayRequest, ExpenseDto, ExpenseRequest, SupplierLedgerDto,
  SupplierPaymentDto, SupplierPaymentRequest
} from './api/generated.models';
import { upsert, workspaceData } from './api/workspace-data';
import { StaffStore } from './staff';
import { ProcurementStore, type Supplier } from './procurement';
import { isoDaysFromNow } from './inventory';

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
interface FinanceSnapshot {
  expenses: Expense[];
  payments: SupplierPayment[];
  ledger: SupplierLedgerDto[];
  closes: DayClose[];
}

const emptyDay: DayCloseSnapshot = {
  invoiceCount: 0,
  salesTotal: 0,
  collectedTotal: 0,
  collectedCash: 0,
  collectedCard: 0,
  collectedMobile: 0,
  collectedBank: 0,
  collectedInsurance: 0,
  refundCount: 0,
  refundsTotal: 0,
  refundsCash: 0,
  claimsCount: 0,
  claimsClaimed: 0,
  claimsApproved: 0,
  expenseCount: 0,
  expensesTotal: 0,
  expensesCash: 0,
  supplierPaymentCount: 0,
  supplierPaymentsTotal: 0,
  shiftCount: 0,
  openShiftCount: 0,
  drawerOpening: 0,
  drawerCashSales: 0,
  drawerCardSales: 0,
  drawerMobileSales: 0,
  drawerPayouts: 0,
  drawerExpected: 0,
  drawerCounted: 0,
  drawerVariance: 0,
  netCash: 0
};

@Injectable({ providedIn: 'root' })
export class DayCloseStore {
  private readonly api = inject(ApiClient);
  private readonly staff = inject(StaffStore);
  private readonly procurement = inject(ProcurementStore);
  private readonly state = workspaceData<FinanceSnapshot>({ expenses: [], payments: [], ledger: [], closes: [] });
  private readonly preview = workspaceData<Record<string, DayCloseSnapshot>>({});
  readonly error = computed(() => this.preview.error() || this.state.error());
  readonly loading = this.state.loading;
  readonly busy = this.state.busy;
  readonly expenses = computed(() => this.state.data().expenses);
  readonly supplierPayments = computed(() => this.state.data().payments);
  readonly closes = computed(() => this.state.data().closes);
  readonly payableTotal = computed(() => this.state.data().ledger.reduce((sum, row) => sum + row.balance, 0));
  readonly overduePayableTotal = computed(() => this.state.data().ledger.reduce((sum, row) => sum + row.overdueAmount, 0));

  load(): Promise<void> {
    const user = this.state.user();
    if (!user?.permissions.includes('reports.financial')) return Promise.resolve();
    return this.state.load(() => forkJoin({
      expenses: this.api.allPages<ExpenseDto>('finance/expenses', { params: { branchId: user.branchId } }),
      payments: this.api.allPages<SupplierPaymentDto>('finance/supplier-payments'),
      ledger: this.api.get<SupplierLedgerDto[]>('finance/payables'),
      closes: this.api.allPages<DayCloseDto>('finance/day-closes', { params: { branchId: user.branchId } })
    }).pipe(map(({ expenses, payments, ledger, closes }) => ({
      expenses: expenses.map(mapExpense), payments: payments.map(mapPayment), ledger, closes: closes.map(mapClose)
    }))), 'Could not load finance.');
  }

  async loadPreview(date: string): Promise<void> {
    await this.preview.query(this.api.get<DayCloseDto>('finance/day-closes/preview', { params: { businessDate: date } }),
      'Could not prepare the day close.', (item) => {
        this.preview.update((state) => ({ ...state, [date]: item.snapshot }));
      });
  }

  hasPreview(date: string): boolean { return !!this.preview.data()[date]; }

  loadDrawers(): void {
    void this.staff.loadShifts();
  }

  todayKey(): string { return isoDaysFromNow(0); }

  expensesOn(date: string): Expense[] {
    return this.expenses().filter((expense) => expense.date === date);
  }

  supplierPaymentsOn(date: string): SupplierPayment[] {
    return this.supplierPayments().filter((payment) => payment.paidAt === date);
  }

  closeFor(date: string): DayClose | undefined {
    return this.closes().find((close) => close.date === date);
  }

  isClosed(date: string): boolean {
    const close = this.closeFor(date);
    return !!close && !close.reopenedAt;
  }

  snapshot(date: string, countedOverride?: number): DayCloseSnapshot {
    const base = this.preview.data()[date] ?? emptyDay;
    if (countedOverride === undefined) return base;
    return {
      ...base, drawerCounted: countedOverride,
      drawerVariance: Math.round((countedOverride - base.drawerExpected) * 100) / 100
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
  async recordExpense(draft: ExpenseDraft): Promise<Expense | undefined> {
    const request: ExpenseRequest = { ...draft, branchId: this.state.user()?.branchId ?? null };
    const result = await this.state.save(this.api.post<ExpenseDto>('finance/expenses', request), 'Could not record the expense.',
      (item) => this.state.update((state) => ({ ...state, expenses: upsert(state.expenses, mapExpense(item)) })));
    return result && mapExpense(result);
  }

  async recordSupplierPayment(supplierId: string, draft: SupplierPaymentDraft): Promise<SupplierPayment | undefined> {
    const request: SupplierPaymentRequest = { ...draft };
    const result = await this.state.save(this.api.post<SupplierPaymentDto>(`finance/suppliers/${supplierId}/payments`, request),
      'Could not record the supplier payment.', (item) => {
        this.state.update((state) => ({ ...state, payments: upsert(state.payments, mapPayment(item)) }));
        return this.load();
      });
    return result && mapPayment(result);
  }

  supplierLedger(): SupplierLedgerRow[] {
    return this.state.data().ledger.flatMap((row) => {
      const supplier = this.procurement.supplierById(row.supplierId);
      return supplier ? [{ ...row, supplier }] : [];
    });
  }

  paymentsFor(id: string): SupplierPayment[] {
    return this.supplierPayments().filter((payment) => payment.supplierId === id);
  }

  async closeDay(date: string, countedCash: number, notes: string): Promise<DayClose | undefined> {
    const request: CloseDayRequest = {
      branchId: this.state.user()?.branchId ?? null, businessDate: date, countedCash, notes
    };
    const result = await this.state.save(this.api.post<DayCloseDto>('finance/day-closes', request),
      'Could not close the business day.', (item) => this.updateClose(item));
    return result && mapClose(result);
  }

  async reopenDay(date: string, reason: string): Promise<boolean> {
    const close = this.closeFor(date);
    if (!close) return false;
    const result = await this.state.save(
      this.api.post<DayCloseDto>(`finance/day-closes/${close.id}/reopen`, { reason }), 'Could not reopen the business day.',
      (item) => this.updateClose(item));
    if (result) await this.loadPreview(date);
    return !!result;
  }

  private updateClose(item: DayCloseDto) {
    this.state.update((state) => ({ ...state, closes: upsert(state.closes, mapClose(item)) }));
  }
}

function mapExpense(dto: ExpenseDto): Expense {
  return { ...dto, category: dto.category as ExpenseCategory, method: dto.method as ExpenseMethod, recordedBy: dto.recordedByName };
}

function mapPayment(dto: SupplierPaymentDto): SupplierPayment {
  return { ...dto, method: dto.method as SupplierPaymentMethod, recordedBy: dto.recordedByName };
}

function mapClose(dto: DayCloseDto): DayClose {
  return {
    ...dto, zNumber: dto.number, date: dto.businessDate, closedBy: dto.closedByName,
    reopenedBy: dto.reopenedByName || null
  };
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
function pad(value: number, length: number): string {
  return String(value).padStart(length, '0');
}
