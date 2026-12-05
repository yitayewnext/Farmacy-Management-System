import { Component, computed, inject, signal } from '@angular/core';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideDownload,
  LucideSearch,
  LucideTruck,
  LucideWallet
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { downloadCsv } from '../../../core/csv';
import { DocumentService } from '../../../core/documents';
import {
  DayCloseStore,
  SUPPLIER_PAYMENT_METHODS,
  SupplierLedgerRow,
  SupplierPayment,
  SupplierPaymentDraft,
  SupplierPaymentMethod
} from '../../../core/day-close';
import { formatDate, formatMoney } from '../../../core/inventory';

import { ProcurementStore } from '../../../core/procurement';

type PayableFilter = 'all' | 'balance' | 'overdue' | 'due' | 'settled';

interface FilterOption {
  value: PayableFilter;
  label: string;
}

@Component({
  selector: 'app-billing-payables',
  standalone: true,
  imports: [
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideCheck,
    LucideDownload,
    LucideSearch,
    LucideTruck,
    LucideWallet
  ],
  templateUrl: './payables.html',
  styleUrl: './payables.scss'
})
export class BillingPayablesComponent {
  readonly store = inject(DayCloseStore);
  private readonly supplierStore = inject(ProcurementStore);

  constructor() { void this.supplierStore.load(); }
  private readonly documents = inject(DocumentService);

  readonly filter = signal<PayableFilter>('balance');
  readonly query = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly submitted = signal(false);
  readonly notice = signal('');
  readonly payment = signal<SupplierPaymentDraft>(this.emptyPayment());

  readonly methods = SUPPLIER_PAYMENT_METHODS;
  readonly formatDate = formatDate;
  readonly formatMoney = formatMoney;

  readonly filters: FilterOption[] = [
    { value: 'balance', label: 'Outstanding' },
    { value: 'overdue', label: 'Overdue' },
    { value: 'due', label: 'Due soon' },
    { value: 'settled', label: 'Settled' },
    { value: 'all', label: 'All' }
  ];

  readonly ledger = computed(() => this.store.supplierLedger());

  readonly counts = computed<Record<PayableFilter, number>>(() => {
    const counts: Record<PayableFilter, number> = {
      all: 0,
      balance: 0,
      overdue: 0,
      due: 0,
      settled: 0
    };
    for (const row of this.ledger()) {
      counts.all += 1;
      if (row.balance > 0) counts.balance += 1;
      if (row.overdueAmount > 0) counts.overdue += 1;
      if (row.dueSoonAmount > 0) counts.due += 1;
      if (row.balance === 0) counts.settled += 1;
    }
    return counts;
  });

  readonly rows = computed<SupplierLedgerRow[]>(() => {
    const filter = this.filter();
    const needle = this.query().trim().toLowerCase();

    return this.ledger()
      .filter((row) => {
        if (filter === 'balance' && row.balance <= 0) return false;
        if (filter === 'overdue' && row.overdueAmount <= 0) return false;
        if (filter === 'due' && row.dueSoonAmount <= 0) return false;
        if (filter === 'settled' && row.balance > 0) return false;
        if (!needle) return true;
        return [row.supplier.name, row.supplier.contactPerson, row.supplier.tin]
          .join(' ')
          .toLowerCase()
          .includes(needle);
      })
      .sort((a, b) => b.balance - a.balance || a.supplier.name.localeCompare(b.supplier.name));
  });

  readonly dueSoonTotal = computed(() =>
    this.ledger().reduce((total, row) => total + row.dueSoonAmount, 0)
  );
  readonly paidThisMonth = computed(() => {
    const prefix = this.store.todayKey().slice(0, 7);
    return this.store
      .supplierPayments()
      .filter((payment) => payment.paidAt.slice(0, 7) === prefix)
      .reduce((total, payment) => total + payment.amount, 0);
  });

  readonly selected = computed<SupplierLedgerRow | undefined>(() =>
    this.ledger().find((row) => row.supplier.id === this.selectedId())
  );

  readonly payments = computed<SupplierPayment[]>(() => {
    const row = this.selected();
    return row ? this.store.paymentsFor(row.supplier.id) : [];
  });

  readonly paymentValid = computed(() => {
    const draft = this.payment();
    const balance = this.selected()?.balance ?? 0;
    const amount = Number(draft.amount);
    return Number.isFinite(amount) && amount > 0 && amount <= balance + 0.005;
  });

  setFilter(value: PayableFilter): void {
    this.filter.set(value);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  view(row: SupplierLedgerRow): void {
    this.selectedId.set(row.supplier.id);
    this.submitted.set(false);
    this.payment.set(this.emptyPayment(row.balance));
  }

  close(): void {
    this.selectedId.set(null);
    this.submitted.set(false);
  }

  patchPayment(patch: Partial<SupplierPaymentDraft>): void {
    this.payment.update((draft) => ({ ...draft, ...patch }));
  }

  payFull(): void {
    this.patchPayment({ amount: this.selected()?.balance ?? 0 });
  }

  async recordPayment(): Promise<void> {
    const row = this.selected();
    if (!row) return;
    this.submitted.set(true);
    if (!this.paymentValid()) return;

    const payment = await this.store.recordSupplierPayment(row.supplier.id, this.payment());
    if (!payment) {
      this.submitted.set(true);
      return;
    }

    this.submitted.set(false);
    this.payment.set(this.emptyPayment(this.selected()?.balance ?? 0));
    this.notice.set(
      `${payment.number} · ${formatMoney(payment.amount)} paid to ${row.supplier.name} by ${
        payment.method
      }.`
    );
  }

  exportCsv(): void {
    downloadCsv(
      'supplier-payables.csv',
      [
        'Supplier',
        'Contact',
        'TIN',
        'Terms',
        'Received value',
        'Paid',
        'Credits',
        'Balance',
        'Overdue',
        'Due soon',
        'Next due',
        'State',
        'Open receipts'
      ],
      this.rows().map((row) => [
        row.supplier.name,
        row.supplier.contactPerson,
        row.supplier.tin,
        row.supplier.terms,
        row.received,
        row.paid,
        row.credits,
        row.balance,
        row.overdueAmount,
        row.dueSoonAmount,
        row.nextDueAt ? formatDate(row.nextDueAt) : '',
        this.stateLabel(row),
        row.openReceipts
      ])
    );
  }

  printPayment(payment: SupplierPayment): void {
    const row = this.selected();
    const supplier = row?.supplier;
    this.documents.print({
      kind: 'Supplier payment voucher',
      title: payment.number,
      subtitle: supplier?.name ?? 'Supplier',
      fields: [
        { label: 'Paid to', value: supplier?.name ?? '' },
        { label: 'TIN', value: supplier?.tin ?? '' },
        { label: 'Paid on', value: formatDate(payment.paidAt) },
        { label: 'Method', value: payment.method },
        { label: 'Reference', value: payment.reference || '—' },
        { label: 'Recorded by', value: payment.recordedBy },
        { label: 'Amount', value: formatMoney(payment.amount) },
        { label: 'Balance now', value: formatMoney(row?.balance ?? 0) }
      ],
      sections: payment.note
        ? [{ heading: 'Note', note: payment.note }]
        : [],
      signatures: ['Paid by', 'Received by'],
      footer: 'Supplier payment voucher · internal control copy'
    });
  }

  dismissNotice(): void {
    this.notice.set('');
  }

  stateLabel(row: SupplierLedgerRow): string {
    if (row.balance <= 0) return 'Settled';
    if (row.overdueAmount > 0) return 'Overdue';
    if (row.dueSoonAmount > 0) return 'Due soon';
    return 'Open';
  }

  stateTone(row: SupplierLedgerRow): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
    if (row.balance <= 0) return 'success';
    if (row.overdueAmount > 0) return 'danger';
    if (row.dueSoonAmount > 0) return 'warning';
    return 'info';
  }

  methodTone(method: SupplierPaymentMethod): 'info' | 'neutral' {
    return method === 'Bank transfer' ? 'info' : 'neutral';
  }

  private emptyPayment(amount = 0): SupplierPaymentDraft {
    return {
      amount: Math.round(amount * 100) / 100,
      method: 'Bank transfer',
      reference: '',
      note: ''
    };
  }
}
