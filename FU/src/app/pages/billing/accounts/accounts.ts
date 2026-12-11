import { focusRecord } from '../../../core/focus-record';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideCreditCard,
  LucideDownload,
  LucidePill,
  LucidePlus,
  LucideSearch
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { downloadCsv } from '../../../core/csv';
import { DocumentAlign, DocumentService } from '../../../core/documents';
import {
  ACCOUNT_TYPES,
  AccountDraft,
  AccountType,
  BillingStore,
  ChronicDraft,
  ChronicMedication,
  CreditState,
  CustomerAccount,
  Invoice,
  PAYMENT_METHODS,
  Payment,
  PaymentDraft
} from '../../../core/billing';
import {
  formatDate,
  formatStamp,
  isoDaysFromNow
} from '../../../core/inventory';

type AccountFilter = 'all' | AccountType;

const STATE_LABEL: Record<CreditState, string> = {
  ok: 'Within limit',
  near: 'Near limit',
  over: 'Over limit'
};

const STATE_RANK: Record<CreditState, number> = {
  over: 0,
  near: 1,
  ok: 2
};

@Component({
  selector: 'app-billing-accounts',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideCheck,
    LucideCreditCard,
    LucideDownload,
    LucidePill,
    LucidePlus,
    LucideSearch
  ],
  templateUrl: './accounts.html',
  styleUrl: './accounts.scss'
})
export class BillingAccountsComponent {
  private readonly documents = inject(DocumentService);

  readonly query = signal('');
  readonly typeFilter = signal<AccountFilter>('all');
  readonly selectedAccountId = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly accountTypes = ACCOUNT_TYPES;
  readonly methods = PAYMENT_METHODS;
  readonly formatMoney = (amount: number): string => this.store.formatCurrency(amount);
  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;

  newOpen = false;
  newSubmitted = false;
  draft: AccountDraft = this.emptyDraft();

  chronicOpen = false;
  chronicSubmitted = false;
  chronicDraft: ChronicDraft = this.emptyChronicDraft();

  paymentError = false;
  payment: PaymentDraft = this.emptyPayment();

  readonly counts = computed<Record<AccountFilter, number>>(() => {
    const counts: Record<AccountFilter, number> = {
      all: 0,
      Corporate: 0,
      'Regular patient': 0
    };

    for (const account of this.store.accounts()) {
      counts.all += 1;
      counts[account.type] += 1;
    }

    return counts;
  });

  readonly rows = computed<CustomerAccount[]>(() => {
    const filter = this.typeFilter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .accounts()
      .filter((account) => {
        if (filter !== 'all' && account.type !== filter) return false;
        if (!query) return true;
        return [account.name, account.code, account.contact, account.phone, account.notes]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => {
        const rank =
          STATE_RANK[this.store.creditState(a)] - STATE_RANK[this.store.creditState(b)];
        return rank !== 0 ? rank : a.name.localeCompare(b.name);
      });
  });

  readonly refills = computed<ChronicMedication[]>(() =>
    [...this.store.refillsDue()].sort((a, b) => a.nextRefill.localeCompare(b.nextRefill))
  );

  constructor(
    public store: BillingStore,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {
    focusRecord(this.route, 'account', this.store.accounts, (record) => this.select(record));
  }

  get selectedAccount(): CustomerAccount | undefined {
    return this.store.accountById(this.selectedAccountId());
  }

  get selectedState(): CreditState {
    const account = this.selectedAccount;
    return account ? this.store.creditState(account) : 'ok';
  }

  get selectedUsedPercent(): number {
    const account = this.selectedAccount;
    return account ? this.usedPercent(account) : 0;
  }

  get selectedAvailable(): number {
    const account = this.selectedAccount;
    return account ? this.store.availableCredit(account) : 0;
  }

  get chronicMeds(): ChronicMedication[] {
    const account = this.selectedAccount;
    return account ? this.store.chronicFor(account.id) : [];
  }

  get accountInvoices(): Invoice[] {
    const account = this.selectedAccount;
    return account
      ? this.store
          .invoicesForAccount(account.id)
          .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))
      : [];
  }

  get openInvoiceCount(): number {
    return this.accountInvoices.filter((invoice) => this.store.invoiceBalance(invoice) > 0)
      .length;
  }

  get openInvoiceBalance(): number {
    const account = this.selectedAccount;
    return account ? this.store.accountOpenInvoiceBalance(account.id) : 0;
  }

  get accountPayments(): Payment[] {
    const account = this.selectedAccount;
    return account ? this.store.paymentsForAccount(account.id) : [];
  }

  get paymentBalance(): number {
    return this.selectedAccount?.balance ?? 0;
  }

  get draftValid(): boolean {
    return !!this.draft.name.trim() && !!this.draft.phone.trim();
  }

  get chronicValid(): boolean {
    return (
      !!this.chronicDraft.medicineId &&
      !!this.chronicDraft.dose.trim() &&
      this.chronicDraft.refillEveryDays >= 7 &&
      !!this.chronicDraft.nextRefill
    );
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  setTypeFilter(filter: AccountFilter): void {
    this.typeFilter.set(filter);
  }

  creditState(account: CustomerAccount): CreditState {
    return this.store.creditState(account);
  }

  stateLabel(account: CustomerAccount): string {
    return STATE_LABEL[this.store.creditState(account)];
  }

  usedPercent(account: CustomerAccount): number {
    if (account.creditLimit <= 0) return account.balance > 0 ? 100 : 0;
    return Math.min(Math.round((account.balance / account.creditLimit) * 100), 100);
  }

  availableCredit(account: CustomerAccount): number {
    return this.store.availableCredit(account);
  }

  chronicCount(account: CustomerAccount): number {
    return this.store.chronicFor(account.id).length;
  }

  nextRefillFor(account: CustomerAccount): ChronicMedication | undefined {
    return this.store.chronicFor(account.id)[0];
  }

  refillCustomer(med: ChronicMedication): string {
    return this.store.accountById(med.accountId)?.name ?? 'Unknown customer';
  }

  medName(med: ChronicMedication): string {
    const medicine = this.store.inventory.medicineById(med.medicineId);
    return medicine ? `${medicine.brand} · ${medicine.strength}` : 'Unknown medicine';
  }

  medSub(med: ChronicMedication): string {
    const medicine = this.store.inventory.medicineById(med.medicineId);
    return medicine ? `${medicine.generic} · ${medicine.form}` : '';
  }

  invoiceStatus(invoice: Invoice): string {
    return this.store.invoiceStatus(invoice);
  }

  allocationLabel(payment: Payment): string {
    if (payment.appliedTo.length === 0) return 'Against prior balance';
    const numbers = payment.appliedTo.map(
      (line) => this.store.invoiceById(line.invoiceId)?.number ?? line.invoiceId
    );
    return `Applied to ${numbers.join(', ')}`;
  }

  select(account: CustomerAccount): void {
    void this.store.loadChronic(account.id);
    this.selectedAccountId.set(account.id);
    this.chronicOpen = false;
    this.chronicSubmitted = false;
    this.chronicDraft = this.emptyChronicDraft();
    this.paymentError = false;
    this.payment = this.emptyPayment(account.balance);
  }

  view(account: CustomerAccount): void {
    this.select(account);
  }

  openRefill(med: ChronicMedication): void {
    const account = this.store.accountById(med.accountId);
    if (account) this.select(account);
  }

  close(): void {
    this.selectedAccountId.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  toggleChronic(): void {
    this.chronicOpen = !this.chronicOpen;
    this.chronicSubmitted = false;
    if (this.chronicOpen) this.chronicDraft = this.emptyChronicDraft();
  }

  onChronicRefillDays(value: number): void {
    this.chronicDraft.refillEveryDays = Math.max(Math.round(Number(value) || 0), 0);
  }

  async saveChronic(): Promise<void> {
    const account = this.selectedAccount;
    if (!account || !this.chronicValid) {
      this.chronicSubmitted = true;
      return;
    }

    const med = await this.store.addChronicMedication(account.id, this.chronicDraft);
    if (!med) {
      this.chronicSubmitted = true;
      return;
    }

    this.chronicOpen = false;
    this.chronicSubmitted = false;
    this.chronicDraft = this.emptyChronicDraft();
    this.notice.set(
      `${this.medName(med)} therapy added for ${account.name} — next refill ${formatDate(
        med.nextRefill
      )}.`
    );
  }

  async markRefilled(med: ChronicMedication): Promise<void> {
    const account = this.selectedAccount;
    if (!account || !(await this.store.markRefilled(med.id))) return;

    const updated = this.store.chronicFor(account.id).find((item) => item.id === med.id);
    this.notice.set(
      `${this.medName(med)} refill logged for ${account.name}${
        updated ? ` — next due ${formatDate(updated.nextRefill)}` : ''
      }.`
    );
  }

  onPayAmount(value: number): void {
    this.payment.amount = Math.round(Math.max(0, Number(value) || 0) * 100) / 100;
  }

  async recordPayment(): Promise<void> {
    const account = this.selectedAccount;
    if (!account) return;

    const payment = await this.store.recordAccountPayment(account.id, this.payment);
    if (!payment) {
      this.paymentError = true;
      return;
    }

    this.paymentError = false;
    const remaining = this.store.accountById(account.id)?.balance ?? 0;
    const settled = payment.appliedTo.length;
    this.notice.set(
      `${payment.number} · ${this.formatMoney(payment.amount)} received from ${account.name}${
        settled ? ` · applied to ${settled} invoice${settled > 1 ? 's' : ''}` : ''
      } — balance ${this.formatMoney(remaining)}.`
    );
    this.payment = this.emptyPayment(remaining);
  }

  exportCsv(): void {
    downloadCsv(
      'accounts.csv',
      [
        'Code',
        'Name',
        'Type',
        'Contact',
        'Phone',
        'Credit limit',
        'Balance',
        'Available credit',
        'Terms (days)',
        'Opened'
      ],
      this.rows().map((account) => [
        account.code,
        account.name,
        account.type,
        account.contact,
        account.phone,
        account.creditLimit,
        account.balance,
        this.store.availableCredit(account),
        account.termsDays,
        formatDate(account.openedAt)
      ])
    );
  }

  printReceipt(payment: Payment): void {
    const account = this.store.accountById(payment.accountId);
    const fields = [
      { label: 'Received from', value: account?.name ?? payment.payerName },
      { label: 'Account', value: account ? `${account.code} · ${account.type}` : '—' },
      { label: 'Received', value: formatDate(payment.receivedAt) },
      { label: 'Method', value: payment.method },
      { label: 'Received by', value: payment.receivedBy },
      { label: 'Amount', value: this.formatMoney(payment.amount) }
    ];
    if (payment.note) fields.push({ label: 'Reference', value: payment.note });
    if (account) {
      fields.push({ label: 'Account balance now', value: this.formatMoney(account.balance) });
    }

    this.documents.print({
      kind: 'Payment receipt',
      title: payment.number,
      subtitle: account?.name ?? payment.payerName,
      fields,
      sections:
        payment.appliedTo.length > 0
          ? [
              {
                heading: 'Applied to invoices',
                table: {
                  columns: ['Invoice', 'Amount applied'],
                  align: ['left', 'right'] as DocumentAlign[],
                  rows: payment.appliedTo.map((line) => [
                    this.store.invoiceById(line.invoiceId)?.number ?? line.invoiceId,
                    this.formatMoney(line.amount)
                  ])
                }
              }
            ]
          : [],
      footer: this.documents.receiptFooter
    });
  }

  openInvoice(invoice: Invoice): void {
    this.close();
    this.router.navigate(['/billing/invoices'], {
      queryParams: { invoice: invoice.id }
    });
  }

  newInvoice(): void {
    const account = this.selectedAccount;
    if (!account) return;
    this.close();
    this.router.navigate(['/billing/invoices'], {
      queryParams: { new: 1, customer: account.id }
    });
  }

  /** Set while the account drawer edits an existing account instead of opening one. */
  editingAccountId: string | null = null;

  openNew(): void {
    this.editingAccountId = null;
    this.draft = this.emptyDraft();
    this.newSubmitted = false;
    this.newOpen = true;
  }

  openEdit(): void {
    const account = this.selectedAccount;
    if (!account) return;
    this.editingAccountId = account.id;
    this.draft = {
      name: account.name, type: account.type, contact: account.contact, phone: account.phone,
      creditLimit: account.creditLimit, termsDays: account.termsDays, notes: account.notes
    };
    this.newSubmitted = false;
    this.newOpen = true;
  }

  closeNew(): void {
    this.newOpen = false;
  }

  readonly confirmArchiveId = signal<string | null>(null);

  archiveBlockReason(account: CustomerAccount): string | null {
    return account.balance !== 0 ? 'Settle the outstanding balance before archiving.' : null;
  }

  async archiveAccount(account: CustomerAccount): Promise<void> {
    if (this.archiveBlockReason(account)) return;
    if (this.confirmArchiveId() !== account.id) {
      this.confirmArchiveId.set(account.id);
      return;
    }
    this.confirmArchiveId.set(null);
    if (!(await this.store.archiveAccount(account.id))) return;
    this.close();
    this.notice.set(`${account.code} · ${account.name} archived.`);
  }

  async saveAccount(): Promise<void> {
    if (!this.draftValid) {
      this.newSubmitted = true;
      return;
    }

    const editing = this.editingAccountId;
    const account = editing
      ? await this.store.updateAccount(editing, this.draft)
      : await this.store.addAccount(this.draft);
    if (!account) {
      this.newSubmitted = true;
      return;
    }

    this.newOpen = false;
    this.newSubmitted = false;
    this.editingAccountId = null;
    if (editing) {
      this.notice.set(`${account.code} · ${account.name} updated.`);
      this.select(account);
      return;
    }
    this.notice.set(
      `${account.code} · ${account.name} opened with a ${this.formatMoney(
        account.creditLimit
      )} limit on ${account.termsDays} day terms.`
    );
    this.select(account);
  }

  private emptyDraft(): AccountDraft {
    return {
      name: '',
      type: 'Corporate',
      contact: '',
      phone: '',
      creditLimit: 50000,
      termsDays: 30,
      notes: ''
    };
  }

  private emptyChronicDraft(): ChronicDraft {
    return {
      medicineId: '',
      dose: '',
      refillEveryDays: 30,
      nextRefill: isoDaysFromNow(30),
      note: ''
    };
  }

  private emptyPayment(amount = 0): PaymentDraft {
    return {
      amount,
      method: 'Bank transfer',
      note: ''
    };
  }
}
