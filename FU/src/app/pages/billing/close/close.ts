import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideCalendar,
  LucideCheck,
  LucideDownload,
  LucideLockKeyhole,
  LucidePrinter,
  LucideRotateCcw
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { downloadCsv } from '../../../core/csv';
import {
  DayClose,
  DayCloseSnapshot,
  DayCloseStore
} from '../../../core/day-close';
import { DocumentAlign, DocumentService } from '../../../core/documents';
import { formatDate, formatMoney, isoDaysFromNow } from '../../../core/inventory';

@Component({
  selector: 'app-billing-close',
  standalone: true,
  imports: [
    RouterLink,
    BadgeComponent,
    ButtonComponent,
    LucideCalendar,
    LucideCheck,
    LucideDownload,
    LucideLockKeyhole,
    LucidePrinter,
    LucideRotateCcw
  ],
  templateUrl: './close.html',
  styleUrl: './close.scss'
})
export class BillingCloseComponent {
  readonly store = inject(DayCloseStore);
  private readonly documents = inject(DocumentService);

  readonly date = signal(this.store.todayKey());
  readonly counted = signal<number | null>(null);
  readonly notes = signal('');
  readonly reopenReason = signal('');
  readonly reopenOpen = signal(false);
  readonly notice = signal('');

  readonly formatMoney = formatMoney;
  readonly formatDate = formatDate;

  readonly base = computed(() => this.store.snapshot(this.date()));
  readonly report = computed(() =>
    this.store.snapshot(this.date(), this.counted() ?? undefined)
  );
  readonly close = computed(() => this.store.closeFor(this.date()));
  readonly isClosed = computed(() => {
    const close = this.close();
    return !!close && !close.reopenedAt;
  });
  readonly view = computed<DayCloseSnapshot>(() =>
    this.isClosed() ? this.close()!.snapshot : this.report()
  );
  readonly drawers = computed(() => this.store.drawerLines(this.date()));
  readonly effectiveCounted = computed(() => this.counted() ?? this.base().drawerCounted);
  readonly variance = computed(() =>
    Math.round((this.effectiveCounted() - this.report().drawerExpected) * 100) / 100
  );
  readonly balanced = computed(() => this.store.withinTolerance(this.variance()));
  readonly recent = computed(() => this.store.closes());
  readonly yesterday = computed(() => isoDaysFromNow(-1));

  constructor() {
    void this.store.loadPreview(this.date());
    this.store.loadDrawers();
  }

  setDate(value: string): void {
    if (!value) return;
    this.date.set(value);
    void this.store.loadPreview(value);
    this.counted.set(null);
    this.notes.set('');
    this.reopenReason.set('');
    this.reopenOpen.set(false);
    this.notice.set('');
  }

  goToday(): void {
    this.setDate(this.store.todayKey());
  }

  goYesterday(): void {
    this.setDate(this.yesterday());
  }

  setCounted(value: string): void {
    const parsed = Number(value);
    this.counted.set(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
  }

  setNotes(value: string): void {
    this.notes.set(value);
  }

  setReopenReason(value: string): void {
    this.reopenReason.set(value);
  }

  toggleReopen(): void {
    this.reopenOpen.set(!this.reopenOpen());
    this.reopenReason.set('');
  }

  async closeDay(): Promise<void> {
    const close = await this.store.closeDay(this.date(), this.effectiveCounted(), this.notes());
    if (!close) {
      this.notice.set(this.store.error() || 'Could not close the business day.');
      return;
    }
    this.counted.set(close.snapshot.drawerCounted);
    this.notice.set(
      `${close.zNumber} closed for ${formatDate(close.date)} — variance ${formatMoney(
        close.snapshot.drawerVariance
      )}.`
    );
  }

  async reopen(): Promise<void> {
    if (!await this.store.reopenDay(this.date(), this.reopenReason())) return;
    this.reopenOpen.set(false);
    this.notice.set(`${this.close()?.zNumber} reopened for corrections.`);
  }

  openClose(close: DayClose): void {
    this.setDate(close.date);
  }

  exportCsv(): void {
    downloadCsv(
      `z-report-${this.date()}.csv`,
      [
        'Shift',
        'Branch',
        'Staff',
        'Opened',
        'Opening float',
        'Cash sales',
        'Card sales',
        'Mobile sales',
        'Payouts',
        'Expected',
        'Counted',
        'Variance',
        'Status'
      ],
      this.drawers().map((line) => [
        line.number,
        line.branch,
        line.staff,
        this.timeOf(line.openedAt),
        line.openingFloat,
        line.cashSales,
        line.cardSales,
        line.mobileSales,
        line.payouts,
        line.expected,
        line.counted ?? '',
        line.variance ?? '',
        line.status
      ])
    );
  }

  printZReport(): void {
    const view = this.view();
    const close = this.close();
    const drawers = this.drawers();
    const notes = this.isClosed() ? close?.notes : this.notes();
    const fields = [
      { label: 'Business date', value: formatDate(this.date()) },
      {
        label: 'Status',
        value: this.isClosed()
          ? `Closed ${this.timeOf(close?.closedAt ?? null)} by ${close?.closedBy}`
          : 'Open · live figures'
      },
      { label: 'Invoice count', value: `${view.invoiceCount}` },
      { label: 'Shifts', value: `${view.shiftCount} · ${view.openShiftCount} open` },
      { label: 'Net sales', value: formatMoney(view.salesTotal) },
      { label: 'Collected', value: formatMoney(view.collectedTotal) },
      { label: 'Refunds', value: formatMoney(view.refundsTotal) },
      { label: 'Drawer variance', value: formatMoney(view.drawerVariance) }
    ];

    this.documents.print({
      kind: 'Z-report',
      title: close?.zNumber ?? 'Provisional Z-report',
      subtitle: formatDate(this.date()),
      fields,
      sections: [
        {
          heading: 'Receipts by method',
          table: {
            columns: ['Method', 'Amount'],
            align: ['left', 'right'] as DocumentAlign[],
            rows: [
              ['Cash', formatMoney(view.collectedCash)],
              ['Card', formatMoney(view.collectedCard)],
              ['Mobile money', formatMoney(view.collectedMobile)],
              ['Bank transfer', formatMoney(view.collectedBank)],
              ['Insurance settlement', formatMoney(view.collectedInsurance)]
            ],
            total: ['Collected', formatMoney(view.collectedTotal)]
          }
        },
        {
          heading: 'Insurance claims',
          fields: [
            { label: 'Claims filed', value: `${view.claimsCount}` },
            { label: 'Claimed value', value: formatMoney(view.claimsClaimed) },
            { label: 'Approved value', value: formatMoney(view.claimsApproved) },
            {
              label: 'Still in review',
              value: formatMoney(view.claimsClaimed - view.claimsApproved)
            }
          ]
        },
        {
          heading: 'Expenses and supplier payouts',
          table: {
            columns: ['Item', 'Count', 'Amount'],
            align: ['left', 'right', 'right'] as DocumentAlign[],
            rows: [
              ['Expenses recorded', `${view.expenseCount}`, formatMoney(view.expensesTotal)],
              ['Expenses paid in cash', '', formatMoney(view.expensesCash)],
              [
                'Supplier payments',
                `${view.supplierPaymentCount}`,
                formatMoney(view.supplierPaymentsTotal)
              ]
            ],
            total: ['Net cash movement', '', formatMoney(view.netCash)]
          }
        },
        {
          heading: 'Drawer reconciliation',
          table: {
            columns: [
              'Shift',
              'Staff',
              'Opening',
              'Cash sales',
              'Payouts',
              'Expected',
              'Counted',
              'Variance',
              'Status'
            ],
            align: [
              'left',
              'left',
              'right',
              'right',
              'right',
              'right',
              'right',
              'right',
              'left'
            ] as DocumentAlign[],
            rows: drawers.map((line) => [
              `${line.number} · ${line.branch}`,
              line.staff,
              formatMoney(line.openingFloat),
              formatMoney(line.cashSales),
              formatMoney(line.payouts),
              formatMoney(line.expected),
              line.counted === null ? '—' : formatMoney(line.counted),
              line.variance === null ? '—' : formatMoney(line.variance),
              line.status
            ]),
            total: [
              'Total',
              '',
              formatMoney(view.drawerOpening),
              formatMoney(view.drawerCashSales),
              formatMoney(view.drawerPayouts),
              formatMoney(view.drawerExpected),
              formatMoney(view.drawerCounted),
              formatMoney(view.drawerVariance),
              ''
            ]
          },
          note: 'Expected cash = opening float + cash sales − payouts. Variance tolerance is Br 20.'
        },
        ...(notes ? [{ heading: 'Close note', note: notes }] : [])
      ],
      signatures: ['Cashier', 'Supervisor', 'Finance'],
      footer: close
        ? `${close.zNumber} · sealed ${this.timeOf(close.closedAt)} by ${close.closedBy}.`
        : 'Provisional report generated before the business day is closed.'
    });
  }

  timeOf(iso: string | null): string {
    if (!iso) return '';
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  }

  dismissNotice(): void {
    this.notice.set('');
  }

  varianceTone(value: number): 'success' | 'warning' | 'danger' {
    if (this.store.withinTolerance(value)) return 'success';
    return Math.abs(value) <= 200 ? 'warning' : 'danger';
  }
}
