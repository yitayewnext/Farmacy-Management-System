import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucideCoins,
  LucideDownload,
  LucidePlus,
  LucideSearch
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { downloadCsv } from '../../../core/csv';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_METHODS,
  Expense,
  ExpenseCategory,
  ExpenseDraft,
  ExpenseMethod,
  DayCloseStore,
  dateKey
} from '../../../core/day-close';
import { formatDate, formatMoney, isoDaysFromNow } from '../../../core/inventory';

type PeriodFilter = 'today' | 7 | 30 | 'all';
type CategoryFilter = 'all' | ExpenseCategory;

interface PeriodOption {
  value: PeriodFilter;
  label: string;
}

@Component({
  selector: 'app-billing-expenses',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideCheck,
    LucideCoins,
    LucideDownload,
    LucidePlus,
    LucideSearch
  ],
  templateUrl: './expenses.html',
  styleUrl: './expenses.scss'
})
export class BillingExpensesComponent {
  readonly store = inject(DayCloseStore);

  readonly period = signal<PeriodFilter>(30);
  readonly category = signal<CategoryFilter>('all');
  readonly query = signal('');
  readonly selected = signal<Expense | null>(null);
  readonly formOpen = signal(false);
  readonly submitted = signal(false);
  readonly notice = signal('');
  readonly draft = signal<ExpenseDraft>(this.emptyDraft());

  readonly categories = EXPENSE_CATEGORIES;
  readonly methods = EXPENSE_METHODS;
  readonly formatDate = formatDate;
  readonly formatMoney = formatMoney;

  readonly periodOptions: PeriodOption[] = [
    { value: 'today', label: 'Today' },
    { value: 7, label: '7 days' },
    { value: 30, label: '30 days' },
    { value: 'all', label: 'All' }
  ];

  private readonly periodExpenses = computed<Expense[]>(() => {
    const period = this.period();
    if (period === 'all') return this.store.expenses();
    const cutoff =
      period === 'today' ? this.store.todayKey() : isoDaysFromNow(-(period - 1));
    return this.store.expenses().filter((expense) => dateKey(expense.date) >= cutoff);
  });

  readonly counts = computed<Record<CategoryFilter, number>>(() => {
    const counts = { all: 0 } as Record<CategoryFilter, number>;
    for (const category of EXPENSE_CATEGORIES) counts[category] = 0;
    for (const expense of this.periodExpenses()) {
      counts.all += 1;
      counts[expense.category] += 1;
    }
    return counts;
  });

  readonly rows = computed<Expense[]>(() => {
    const category = this.category();
    const needle = this.query().trim().toLowerCase();
    return this.periodExpenses()
      .filter((expense) => {
        if (category !== 'all' && expense.category !== category) return false;
        if (!needle) return true;
        return [expense.vendor, expense.description, expense.reference, expense.recordedBy]
          .join(' ')
          .toLowerCase()
          .includes(needle);
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  });

  readonly total = computed(() =>
    this.rows().reduce((sum, expense) => sum + expense.amount, 0)
  );
  readonly cashTotal = computed(() =>
    this.rows()
      .filter((expense) => expense.method === 'Cash')
      .reduce((sum, expense) => sum + expense.amount, 0)
  );
  readonly todayTotal = computed(() =>
    this.store
      .expensesOn(this.store.todayKey())
      .reduce((sum, expense) => sum + expense.amount, 0)
  );
  readonly largestCategory = computed(() => {
    const totals = new Map<ExpenseCategory, number>();
    for (const expense of this.rows()) {
      totals.set(expense.category, (totals.get(expense.category) ?? 0) + expense.amount);
    }
    let top: { category: ExpenseCategory; amount: number } | null = null;
    totals.forEach((amount, category) => {
      if (!top || amount > top.amount) top = { category, amount };
    });
    return top as { category: ExpenseCategory; amount: number } | null;
  });

  readonly draftValid = computed(() => {
    const draft = this.draft();
    return (
      !!draft.vendor.trim() &&
      Number.isFinite(Number(draft.amount)) &&
      Number(draft.amount) > 0
    );
  });

  setPeriod(value: PeriodFilter): void {
    this.period.set(value);
  }

  setCategory(value: CategoryFilter): void {
    this.category.set(value);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  view(expense: Expense): void {
    this.selected.set(expense);
  }

  closeDetail(): void {
    this.selected.set(null);
  }

  openForm(): void {
    this.draft.set(this.emptyDraft());
    this.submitted.set(false);
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
  }

  patchDraft(patch: Partial<ExpenseDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...patch }));
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (!this.draftValid()) return;
    const expense = await this.store.recordExpense(this.draft());
    if (!expense) {
      this.submitted.set(true);
      return;
    }
    this.formOpen.set(false);
    this.submitted.set(false);
    this.notice.set(
      `${expense.number} · ${formatMoney(expense.amount)} recorded for ${expense.vendor}.`
    );
  }

  dismissNotice(): void {
    this.notice.set('');
  }

  methodTone(method: ExpenseMethod): 'neutral' | 'info' | 'warning' {
    if (method === 'Cash') return 'warning';
    return method === 'Bank transfer' ? 'info' : 'neutral';
  }

  exportCsv(): void {
    downloadCsv(
      'expenses.csv',
      [
        'Number',
        'Date',
        'Category',
        'Vendor',
        'Description',
        'Method',
        'Reference',
        'Amount',
        'Recorded by'
      ],
      this.rows().map((expense) => [
        expense.number,
        dateKey(expense.date),
        expense.category,
        expense.vendor,
        expense.description,
        expense.method,
        expense.reference,
        expense.amount.toFixed(2),
        expense.recordedBy
      ])
    );
  }

  private emptyDraft(): ExpenseDraft {
    return {
      date: this.store.todayKey(),
      category: 'Supplies',
      vendor: '',
      description: '',
      amount: 0,
      method: 'Cash',
      reference: '',
      note: ''
    };
  }
}
