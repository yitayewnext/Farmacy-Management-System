import { focusRecord } from '../../../core/focus-record';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideDownload,
  LucidePrinter,
  LucideReceipt,
  LucideSearch,
  LucideWallet
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { downloadCsv } from '../../../core/csv';
import { DocumentAlign, DocumentService } from '../../../core/documents';
import {
  BillingStore,
  Claim,
  CustomerAccount,
  Invoice,
  InvoiceDraft,
  InvoiceLine,
  InvoiceStatus,
  PAYMENT_METHODS,
  Payment,
  PaymentDraft,
  Payer,
  Policy,
  StockShortage
} from '../../../core/billing';
import { baseUnits, formatDate, formatStamp, type QuantityUnit } from '../../../core/inventory';

type InvoiceFilter = 'all' | InvoiceStatus;

const STATUS_FILTERS: InvoiceStatus[] = [
  'Paid',
  'Part paid',
  'Outstanding',
  'Overdue',
  'On account',
  'Covered',
  'Void'
];

@Component({
  selector: 'app-billing-invoices',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideCheck,
    LucideDownload,
    LucidePrinter,
    LucideReceipt,
    LucideSearch,
    LucideWallet
  ],
  templateUrl: './invoices.html',
  styleUrl: './invoices.scss'
})
export class BillingInvoicesComponent {
  private readonly documents = inject(DocumentService);

  readonly query = signal('');
  readonly statusFilter = signal<InvoiceFilter>('all');
  readonly selectedId = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly statusFilters = STATUS_FILTERS;
  readonly methods = PAYMENT_METHODS;
  readonly formatMoney = (amount: number): string => this.store.formatCurrency(amount);
  readonly formatPrice = this.formatMoney;
  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;

  newOpen = false;
  newSubmitted = false;
  paymentError = false;
  voidOpen = false;
  voidReason = '';
  voidError: string | null = null;
  draft: InvoiceDraft = this.emptyDraft();
  payment: PaymentDraft = this.emptyPayment();

  readonly counts = computed<Record<InvoiceFilter, number>>(() => {
    const counts: Record<InvoiceFilter, number> = {
      all: 0,
      Paid: 0,
      'Part paid': 0,
      Outstanding: 0,
      Overdue: 0,
      'On account': 0,
      Covered: 0,
      Void: 0
    };

    for (const invoice of this.store.invoices()) {
      counts.all += 1;
      counts[this.store.invoiceStatus(invoice)] += 1;
    }

    return counts;
  });

  readonly rows = computed<Invoice[]>(() => {
    const filter = this.statusFilter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .invoices()
      .filter((invoice) => {
        if (filter !== 'all' && this.store.invoiceStatus(invoice) !== filter) return false;
        if (!query) return true;
        const account = this.store.accountById(invoice.customerId);
        const payer = this.store.payerById(invoice.payerId);
        return [
          invoice.number,
          invoice.customerName,
          account?.code ?? 'walk-in',
          account?.type ?? '',
          payer?.name ?? 'self-pay',
          invoice.note
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  });

  constructor(
    public store: BillingStore,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {
    focusRecord(this.route, 'invoice', this.store.invoices, (record) => this.select(record));

    const params = this.route.snapshot.queryParamMap;
    if (params.get('new') === '1') {
      this.openNew(params.get('customer') ?? '');
    }
  }

  get selectedInvoice(): Invoice | undefined {
    return this.store.invoiceById(this.selectedId());
  }

  get selectedPayer(): Payer | undefined {
    return this.store.payerById(this.selectedInvoice?.payerId ?? null);
  }

  get selectedPolicy(): Policy | undefined {
    return this.store.policyById(this.selectedInvoice?.policyId ?? null);
  }

  get selectedClaim(): Claim | undefined {
    const invoice = this.selectedInvoice;
    return invoice ? this.store.claimsForInvoice(invoice.id)[0] : undefined;
  }

  get selectedPayments(): Payment[] {
    const invoice = this.selectedInvoice;
    return invoice ? this.store.paymentsFor(invoice.id) : [];
  }

  get paymentBalance(): number {
    const invoice = this.selectedInvoice;
    return invoice ? this.store.invoiceBalance(invoice) : 0;
  }

  get voidBlockReason(): string | null {
    const invoice = this.selectedInvoice;
    return invoice ? this.store.voidBlockReason(invoice) : null;
  }

  get selectedCopay(): number {
    const policy = this.selectedPolicy;
    if (policy) return policy.copay;
    return this.selectedPayer?.defaultCopay ?? 0;
  }

  get accountSelected(): CustomerAccount | undefined {
    return this.store.accountById(this.draft.customerId);
  }

  get policyOptions(): Policy[] {
    if (!this.draft.customerId || !this.draft.payerId) return [];
    return this.store
      .policiesFor(this.draft.customerId)
      .filter((policy) => policy.payerId === this.draft.payerId);
  }

  get copayRate(): number {
    if (!this.draft.payerId) return 0;
    const policy = this.policyOptions.find((item) => item.id === this.draft.policyId);
    if (policy) return policy.copay;
    return this.store.payerById(this.draft.payerId)?.defaultCopay ?? 0;
  }

  get subtotal(): number {
    return this.draft.lines.reduce((total, line) => total + this.lineTotal(line), 0);
  }

  get vatRate(): number {
    return this.store.vatRate();
  }

  get discount(): number {
    const amount = this.draft.discount ?? 0;
    return Number.isFinite(amount) ? Math.max(0, Math.min(amount, this.subtotal)) : 0;
  }

  get vatAmount(): number {
    return this.store.taxOn(this.subtotal - this.discount);
  }

  get invoiceTotal(): number {
    return Math.round((this.subtotal - this.discount + this.vatAmount) * 100) / 100;
  }

  get coverage(): number {
    return this.draft.payerId ? Math.round(this.invoiceTotal * this.copayRate) / 100 : 0;
  }

  get patientDue(): number {
    return this.store.roundCustomerTotal(this.invoiceTotal - this.coverage);
  }

  get remainingCredit(): number {
    const account = this.accountSelected;
    return account ? this.store.availableCredit(account) : 0;
  }

  get canChargeAccount(): boolean {
    const account = this.accountSelected;
    if (!account || account.creditLimit <= 0) return false;
    return account.balance + this.patientDue <= account.creditLimit;
  }

  get draftValid(): boolean {
    const amount = this.draft.discount ?? 0;
    if (amount < 0 || amount > this.subtotal || (amount > 0 && !this.draft.discountReason?.trim())) return false;
    const account = this.accountSelected;
    const named = !!account || !!this.draft.walkInName.trim();
    const lines = this.draft.lines.filter(
      (line) => line.medicineId && line.qty > 0
    );
    if (!named || lines.length === 0) return false;
    if (this.draft.onAccount && !this.canChargeAccount) return false;
    return true;
  }

  get stockShortages(): StockShortage[] {
    return this.store.stockShortages(this.draft);
  }

  get stockShortageLabel(): string {
    return this.stockShortages
      .map((item) => `${item.name} — ${item.required} requested, ${item.sellable} sellable`)
      .join('; ');
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  setStatusFilter(filter: InvoiceFilter): void {
    this.statusFilter.set(filter);
  }

  statusLabel(invoice: Invoice): InvoiceStatus {
    return this.store.invoiceStatus(invoice);
  }

  balance(invoice: Invoice): number {
    return this.store.invoiceBalance(invoice);
  }

  accountLabel(invoice: Invoice): string {
    const account = this.store.accountById(invoice.customerId);
    return account ? `${account.code} · ${account.type}` : 'Walk-in';
  }

  payerLabel(invoice: Invoice): string {
    return this.store.payerById(invoice.payerId)?.name ?? 'Self-pay';
  }

  selectedCopayLabel(invoice: Invoice): string {
    const policy = this.store.policyById(invoice.policyId);
    if (policy) return `${policy.number} · ${policy.copay}% copay`;
    const payer = this.store.payerById(invoice.payerId);
    return payer ? `No policy · ${payer.defaultCopay}% default` : '';
  }

  medicineFor(line: InvoiceLine): string {
    const medicine = this.store.inventory.medicineById(line.medicineId);
    return medicine ? `${medicine.brand} · ${medicine.strength}` : 'Unknown medicine';
  }

  medicineSub(line: InvoiceLine): string {
    const medicine = this.store.inventory.medicineById(line.medicineId);
    return medicine ? `${medicine.generic} · ${medicine.form}` : '';
  }

  claimFor(invoice: Invoice): Claim | undefined {
    return this.store.claimsForInvoice(invoice.id)[0];
  }

  select(invoice: Invoice): void {
    this.selectedId.set(invoice.id);
    this.payment = this.emptyPayment(invoice ? this.store.invoiceBalance(invoice) : 0);
    this.paymentError = false;
    this.voidOpen = false;
    this.voidReason = '';
    this.voidError = null;
  }

  view(invoice: Invoice): void {
    this.select(invoice);
  }

  close(): void {
    this.selectedId.set(null);
    this.voidOpen = false;
    this.voidReason = '';
    this.voidError = null;
  }

  requestVoid(): void {
    const invoice = this.selectedInvoice;
    if (!invoice) return;
    this.voidOpen = true;
    this.voidReason = '';
    this.voidError = this.store.voidBlockReason(invoice);
  }

  closeVoid(): void {
    this.voidOpen = false;
    this.voidReason = '';
    this.voidError = null;
  }

  async confirmVoid(): Promise<void> {
    const invoice = this.selectedInvoice;
    if (!invoice) return;

    const voided = await this.store.voidInvoice(invoice.id, this.voidReason);
    if (!voided) {
      this.voidError = this.store.voidBlockReason(invoice) ?? 'The invoice could not be voided.';
      return;
    }

    this.voidOpen = false;
    this.voidError = null;
    this.voidReason = '';
    this.notice.set(
      `${invoice.number} void — stock returned to inventory and any draft claim or account charge reversed.`
    );
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  openClaim(claim: Claim): void {
    this.router.navigate(['/billing/claims'], { queryParams: { claim: claim.id } });
  }

  openNew(customerId = ''): void {
    this.selectedId.set(null);
    this.draft = this.emptyDraft();
    this.newSubmitted = false;
    if (customerId) this.applyCustomer(customerId);
    this.newOpen = true;
  }

  closeNew(): void {
    this.newOpen = false;
  }

  onCustomerChange(customerId: string): void {
    this.applyCustomer(customerId);
  }

  onPayerChange(payerId: string): void {
    this.draft.payerId = payerId;
    this.draft.policyId = '';
    if (!payerId) return;
    const policy = this.store
      .policiesFor(this.draft.customerId)
      .find((item) => item.payerId === payerId);
    if (policy) this.draft.policyId = policy.id;
  }

  onPolicyChange(policyId: string): void {
    this.draft.policyId = policyId;
  }

  onWalkInName(value: string): void {
    this.draft.walkInName = value;
  }

  onAccountToggle(value: boolean): void {
    this.draft.onAccount = value && this.canChargeAccount;
  }

  addLine(): void {
    this.draft.lines.push({ medicineId: '', qty: 1 });
  }

  removeLine(index: number): void {
    if (this.draft.lines.length <= 1) return;
    this.draft.lines.splice(index, 1);
  }

  onLineMedicine(index: number, medicineId: string): void {
    const line = this.draft.lines[index];
    if (line) line.medicineId = medicineId;
  }

  onLineQty(index: number, value: number): void {
    const line = this.draft.lines[index];
    if (!line) return;
    line.qty = Math.max(Math.round(Number(value) || 0), 0);
  }

  lineTotal(line: InvoiceLine | { medicineId: string; qty: number; quantityUnit?: QuantityUnit }): number {
    const medicine = this.store.inventory.medicineById(line.medicineId);
    if (!medicine || line.qty <= 0) return 0;
    return medicine.unitPrice * baseUnits(line.qty, medicine, 'quantityUnit' in line ? line.quantityUnit : 'unit');
  }

  onPayAmount(value: number): void {
    this.payment.amount = Math.round(Math.max(0, Number(value) || 0) * 100) / 100;
  }

  async saveInvoice(): Promise<void> {
    if (!this.draftValid) {
      this.newSubmitted = true;
      return;
    }

    if (this.stockShortages.length > 0) {
      this.newSubmitted = true;
      return;
    }

    const invoice = await this.store.addInvoice(this.draft);
    if (!invoice) {
      this.newSubmitted = true;
      return;
    }

    const claim = this.claimFor(invoice);
    this.newOpen = false;
    this.newSubmitted = false;
    this.draft = this.emptyDraft();
    this.notice.set(
      `${invoice.number} · ${invoice.customerName} billed ${this.formatMoney(
        invoice.subtotal + invoice.tax
      )} (incl. ${this.formatMoney(invoice.tax)} VAT)${
        invoice.coverage > 0 ? ` · ${this.formatMoney(invoice.coverage)} covered by payer` : ''
      }${claim ? ` · claim ${claim.number} drafted` : ''}.`
    );
    this.select(invoice);
  }

  exportCsv(): void {
    downloadCsv(
      'invoices.csv',
      [
        'Invoice',
        'Issued',
        'Due',
        'Customer',
        'Account',
        'Payer',
        'Subtotal',
        'VAT',
        'Total',
        'Coverage',
        'Patient due',
        'Paid',
        'Balance',
        'Status',
        'On account'
      ],
      this.rows().map((invoice) => [
        invoice.number,
        formatDate(invoice.issuedAt),
        formatDate(invoice.dueAt),
        invoice.customerName,
        this.accountLabel(invoice),
        this.payerLabel(invoice),
        invoice.subtotal,
        invoice.tax,
        invoice.subtotal + invoice.tax,
        invoice.coverage,
        invoice.patientDue,
        invoice.paid,
        this.store.invoiceBalance(invoice),
        this.store.invoiceStatus(invoice),
        invoice.onAccount ? 'Yes' : 'No'
      ])
    );
  }

  printInvoice(invoice: Invoice): void {
    const account = this.store.accountById(invoice.customerId);
    const payer = this.store.payerById(invoice.payerId);
    const policy = this.store.policyById(invoice.policyId);
    const payments = this.store.paymentsFor(invoice.id);
    const fields = [
      { label: 'Issued', value: formatDate(invoice.issuedAt) },
      { label: 'Due', value: formatDate(invoice.dueAt) },
      { label: 'Status', value: this.store.invoiceStatus(invoice) },
      { label: 'Account', value: account ? `${account.code} · ${account.type}` : 'Walk-in' },
      { label: 'Payer', value: payer?.name ?? 'Self-pay' },
      {
        label: 'Policy',
        value: policy ? `${policy.number} · ${policy.plan}` : 'No policy on file'
      }
    ];
    if (invoice.note) fields.push({ label: 'Note', value: invoice.note });
    if (invoice.voidedAt) {
      fields.push({ label: 'Voided', value: formatStamp(invoice.voidedAt) });
    }
    if (invoice.voidReason) fields.push({ label: 'Void reason', value: invoice.voidReason });

    this.documents.print({
      kind: 'Invoice',
      title: invoice.number,
      subtitle: invoice.customerName,
      fields,
      sections: [
        {
          heading: 'Items',
          table: {
            columns: ['Item', 'Qty', 'Unit price', 'Amount'],
            align: ['left', 'right', 'right', 'right'] as DocumentAlign[],
            rows: invoice.lines.map((line) => [
              `${this.medicineFor(line)} · ${this.medicineSub(line)}`,
              `${line.qty}`,
              this.formatPrice(line.unitPrice),
              this.formatMoney(line.qty * line.unitPrice)
            ])
          }
        },
        {
          heading: 'Summary',
          fields: [
            ...(invoice.discount ? [{ label: 'Discount', value: this.formatPrice(invoice.discount) }] : []),
            { label: 'Net subtotal', value: this.formatMoney(invoice.subtotal) },
            ...(invoice.tax > 0
              ? [{ label: `VAT (${invoice.taxRate}%)`, value: this.formatMoney(invoice.tax) }]
              : []),
            {
              label: 'Invoice total',
              value: this.formatMoney(invoice.subtotal + invoice.tax)
            },
            ...(invoice.coverage > 0
              ? [{ label: 'Payer coverage', value: `− ${this.formatMoney(invoice.coverage)}` }]
              : []),
            { label: 'Customer due', value: this.formatMoney(invoice.patientDue) },
            { label: 'Paid', value: this.formatMoney(invoice.paid) },
            { label: 'Balance', value: this.formatMoney(this.store.invoiceBalance(invoice)) }
          ]
        },
        ...(payments.length > 0
          ? [
              {
                heading: 'Payments',
                table: {
                  columns: ['Receipt', 'Method', 'Received', 'Amount'],
                  align: ['left', 'left', 'left', 'right'] as DocumentAlign[],
                  rows: payments.map((payment) => [
                    payment.number,
                    payment.method,
                    formatDate(payment.receivedAt),
                    this.formatMoney(payment.amount)
                  ])
                }
              }
            ]
          : [])
      ],
      footer: this.documents.receiptFooter
    });
  }

  printReceipt(payment: Payment, invoice?: Invoice): void {
    const account = invoice
      ? this.store.accountById(invoice.customerId)
      : this.store.accountById(payment.accountId);
    const recipient = invoice?.customerName ?? account?.name ?? payment.payerName;
    const fields = [
      { label: 'Received from', value: recipient },
      { label: 'Received', value: formatDate(payment.receivedAt) },
      { label: 'Method', value: payment.method },
      { label: 'Received by', value: payment.receivedBy },
      { label: 'Amount', value: this.formatMoney(payment.amount) }
    ];
    if (payment.note) fields.push({ label: 'Reference', value: payment.note });
    if (invoice) {
      fields.push({
        label: 'Invoice balance now',
        value: this.formatMoney(this.store.invoiceBalance(invoice))
      });
    } else if (account) {
      fields.push({ label: 'Account balance now', value: this.formatMoney(account.balance) });
    }

    this.documents.print({
      kind: 'Payment receipt',
      title: payment.number,
      subtitle: invoice ? `${recipient} · ${invoice.number}` : recipient,
      fields,
      sections:
        payment.appliedTo.length > 0
          ? [
              {
                heading: 'Applied to',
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

  async recordPayment(): Promise<void> {
    const invoice = this.selectedInvoice;
    if (!invoice) return;

    const payment = await this.store.recordInvoicePayment(invoice.id, this.payment);
    if (!payment) {
      this.paymentError = true;
      return;
    }

    this.paymentError = false;
    this.notice.set(
      `${payment.number} · ${this.formatMoney(payment.amount)} received from ${
        invoice.customerName
      } via ${payment.method.toLowerCase()}.`
    );
    this.payment = this.emptyPayment(this.store.invoiceBalance(invoice));
  }

  private applyCustomer(customerId: string): void {
    this.draft.customerId = customerId;
    this.draft.onAccount = false;
    this.draft.payerId = '';
    this.draft.policyId = '';
    if (!customerId) return;

    const account = this.store.accountById(customerId);
    if (!account) return;
    const policies = this.store.policiesFor(account.id);
    const policy =
      policies.find((item) => this.store.policyStatus(item) === 'Verified') ?? policies[0];
    if (policy) {
      this.draft.payerId = policy.payerId;
      this.draft.policyId = policy.id;
    }
  }

  private emptyDraft(): InvoiceDraft {
    return {
      customerId: '',
      walkInName: '',
      payerId: '',
      policyId: '',
      onAccount: false,
      lines: [{ medicineId: '', qty: 1 }],
      note: ''
    };
  }

  private emptyPayment(amount = 0): PaymentDraft {
    return {
      amount,
      method: 'Cash',
      note: ''
    };
  }
}
