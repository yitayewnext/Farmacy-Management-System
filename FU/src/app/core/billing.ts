import { Injectable, computed, inject, signal } from '@angular/core';
import { forkJoin, map, of, switchMap } from 'rxjs';
import { ApiClient } from './api/api-client';
import type {
  PayerDto, PayerRequest, PolicyDto, PolicyRequest, ClaimDto, InvoiceDto, CreateInvoiceRequest,
  PaymentDto, RecordPaymentRequest, RefundPaymentRequest, CustomerAccountDto, CustomerAccountRequest,
  ChronicMedicationDto, ChronicMedicationRequest, CreateInvoiceReturnRequest, InvoiceReturnDto
} from './api/generated.models';
import { upsert, workspaceData } from './api/workspace-data';
import { InventoryStore, baseUnits, daysUntil, formatPrice, type QuantityUnit } from './inventory';
import { SettingsStore } from './settings';

const MS_DAY = 86_400_000;

export type PayerType = 'Insurer' | 'Third-party administrator' | 'Corporate scheme';

export type PolicyStatus = 'Verified' | 'Pending' | 'Expired';

export type ClaimStatus =
  | 'Draft'
  | 'Submitted'
  | 'In review'
  | 'Approved'
  | 'Partially approved'
  | 'Rejected'
  | 'Paid';

export type InvoiceStatus =
  | 'Paid'
  | 'Part paid'
  | 'Outstanding'
  | 'Overdue'
  | 'On account'
  | 'Covered'
  | 'Void';

export type PaymentMethod =
  | 'Cash'
  | 'Card'
  | 'Mobile money'
  | 'Bank transfer'
  | 'Insurance settlement';

export type AccountType = 'Corporate' | 'Regular patient';

export type CreditState = 'ok' | 'near' | 'over';

export type RefillState = 'overdue' | 'due' | 'upcoming';

export interface Payer {
  id: string;
  code: string;
  name: string;
  type: PayerType;
  contactPerson: string;
  phone: string;
  email: string;
  defaultCopay: number;
  settlementDays: number;
  notes: string;
}

export interface Policy {
  id: string;
  number: string;
  payerId: string;
  customerId: string;
  memberId: string;
  plan: string;
  copay: number;
  annualLimit: number;
  usedAmount: number;
  validUntil: string;
  status: Exclude<PolicyStatus, 'Expired'>;
  verifiedAt: string | null;
  note: string;
}

export interface Claim {
  id: string;
  number: string;
  invoiceId: string;
  payerId: string;
  policyId: string | null;
  customerId: string | null;
  claimed: number;
  approved: number;
  status: ClaimStatus;
  createdAt: string;
  submittedAt: string | null;
  settledAt: string | null;
  note: string;
}

export interface InvoiceLine {
  medicineName?: string;
  lineTotal?: number;
  medicineId: string;
  qty: number;
  unitPrice: number;
}

export interface Invoice {
  status?: InvoiceStatus;
  balance?: number;
  dispenseId?: string | null;
  discount?: number;
  discountReason?: string;
  id: string;
  number: string;
  customerId: string | null;
  customerName: string;
  payerId: string | null;
  policyId: string | null;
  lines: InvoiceLine[];
  subtotal: number;
  taxRate: number;
  tax: number;
  coverage: number;
  patientDue: number;
  paid: number;
  onAccount: boolean;
  issuedAt: string;
  dueAt: string;
  note: string;
  stockTaken?: { batchId: string; batchNo: string; medicineId: string; qty: number; returned: number }[];
  voidedAt?: string | null;
  voidReason?: string;
}

export interface PaymentAllocation {
  invoiceId: string;
  amount: number;
}

export interface Payment {
  id: string;
  number: string;
  invoiceId: string | null;
  accountId: string | null;
  claimId: string | null;
  appliedTo: PaymentAllocation[];
  payerName: string;
  amount: number;
  method: PaymentMethod;
  receivedAt: string;
  receivedBy: string;
  note: string;
  refundOfPaymentId: string | null;
  refundedAt: string | null;
  refundReason: string;
}

export interface CustomerAccount {
  id: string;
  code: string;
  type: AccountType;
  name: string;
  contact: string;
  phone: string;
  creditLimit: number;
  balance: number;
  openingBalance: number;
  termsDays: number;
  patientId?: string;
  notes: string;
  openedAt: string;
}

export interface ChronicMedication {
  id: string;
  accountId: string;
  medicineId: string;
  dose: string;
  refillEveryDays: number;
  nextRefill: string;
  lastRefilledAt: string;
  note: string;
}

export interface PayerDraft {
  name: string;
  type: PayerType;
  contactPerson: string;
  phone: string;
  email: string;
  defaultCopay: number;
  settlementDays: number;
  notes: string;
}

export interface PolicyDraft {
  customerId: string;
  payerId: string;
  plan: string;
  memberId: string;
  copay: number;
  annualLimit: number;
  validUntil: string;
  note: string;
}

export interface AccountDraft {
  name: string;
  type: AccountType;
  contact: string;
  phone: string;
  creditLimit: number;
  termsDays: number;
  notes: string;
}

export interface InvoiceLineDraft {
  quantityUnit?: QuantityUnit;
  medicineId: string;
  qty: number;
}

export interface InvoiceDraft {
  discount?: number;
  discountReason?: string;
  customerId: string;
  walkInName: string;
  payerId: string;
  policyId: string;
  onAccount: boolean;
  lines: InvoiceLineDraft[];
  note: string;
}

export interface StockShortage {
  medicineId: string;
  name: string;
  required: number;
  sellable: number;
}

export interface PaymentDraft {
  amount: number;
  method: PaymentMethod;
  note: string;
}

export interface ChronicDraft {
  medicineId: string;
  dose: string;
  refillEveryDays: number;
  nextRefill: string;
  note: string;
}

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'Card',
  'Mobile money',
  'Bank transfer',
  'Insurance settlement'
];

export const PAYER_TYPES: PayerType[] = [
  'Insurer',
  'Third-party administrator',
  'Corporate scheme'
];

export const ACCOUNT_TYPES: AccountType[] = ['Corporate', 'Regular patient'];

interface BillingSnapshot {
  payers: Payer[];
  policies: Policy[];
  claims: Claim[];
  invoices: Invoice[];
  payments: Payment[];
  accounts: CustomerAccount[];
  chronic: ChronicMedication[];
}

@Injectable({ providedIn: 'root' })
export class BillingStore {
  readonly inventory = inject(InventoryStore);
  private readonly api = inject(ApiClient);
  private readonly settings = inject(SettingsStore);
  private readonly state = workspaceData<BillingSnapshot>({
    payers: [], policies: [], claims: [], invoices: [], payments: [], accounts: [], chronic: []
  });

  readonly loading = this.state.loading;
  readonly busy = this.state.busy;
  readonly error = this.state.error;
  readonly canDiscount = computed(() => this.state.user()?.permissions.includes("billing.discount") ?? false);
  readonly canRecordRefunds = computed(() => this.state.user()?.permissions.includes("refunds.record") ?? false);
  readonly payers = computed(() => this.state.data().payers);
  readonly policies = computed(() => this.state.data().policies);
  readonly claims = computed(() => this.state.data().claims);
  readonly invoices = computed(() => this.state.data().invoices);
  readonly payments = computed(() => this.state.data().payments);
  readonly accounts = computed(() => this.state.data().accounts);
  readonly chronicMeds = computed(() => this.state.data().chronic);

  load(): Promise<void> {
    const options = { params: { branchId: this.state.user()?.branchId } };
    return this.state.load(() => forkJoin({
      payers: this.api.allPages<PayerDto>('billing/payers'),
      policies: this.api.allPages<PolicyDto>('billing/policies'),
      claims: this.api.allPages<ClaimDto>('billing/claims', options),
      invoices: this.api.allPages<InvoiceDto>('billing/invoices', options),
      payments: this.api.allPages<PaymentDto>('billing/payments', options),
      accounts: this.api.allPages<CustomerAccountDto>('billing/accounts')
    }).pipe(map(({ payers, policies, claims, invoices, payments, accounts }) => ({
      payers: payers.map(mapPayer), policies: policies.map(mapPolicy), claims: claims.map(mapClaim),
      invoices: invoices.map(mapInvoice), payments: payments.map(mapPayment), accounts: accounts.map(mapAccount),
      chronic: this.state.data().chronic
    }))), 'Could not load billing.');
  }

  async loadChronic(accountId: string): Promise<void> {
    await this.state.save(this.api.get<ChronicMedicationDto[]>(`billing/accounts/${accountId}/chronic`),
      'Could not load chronic medications.', (items) => this.state.update((state) => ({
        ...state, chronic: [...state.chronic.filter((item) => item.accountId !== accountId), ...items.map(mapChronic)]
      })));
  }

  readonly vatRate = computed(() => this.settings.finance().vatRate);
  readonly nextInvoiceNumber = computed(() => this.settings.nextInvoiceNumber());
  readonly nextReceiptNumber = computed(() => this.settings.nextReceiptNumber());

  readonly weekInvoices = computed(() =>
    this.invoices().filter(
      (invoice) =>
        !invoice.voidedAt &&
        new Date(invoice.issuedAt).getTime() >= Date.now() - 7 * MS_DAY
    )
  );

  readonly weekBilled = computed(() =>
    sum(this.weekInvoices().map((invoice) => invoice.subtotal))
  );

  readonly weekCollected = computed(() =>
    sum(
      this.payments()
        .filter((payment) => new Date(payment.receivedAt).getTime() >= Date.now() - 7 * MS_DAY)
        .map((payment) => payment.amount)
    )
  );

  readonly customerOutstanding = computed(
    () =>
      sum(
        this.invoices()
          .filter((invoice) => !invoice.onAccount)
          .map((invoice) => this.invoiceBalance(invoice))
      ) + sum(this.accounts().map((account) => account.balance))
  );

  readonly overdueInvoices = computed(() =>
    this.invoices().filter((invoice) => this.invoiceStatus(invoice) === 'Overdue')
  );

  readonly openClaims = computed(() =>
    this.claims().filter(
      (claim) =>
        claim.status === 'Draft' ||
        claim.status === 'Submitted' ||
        claim.status === 'In review'
    )
  );

  readonly unsettledClaims = computed(() =>
    this.claims().filter(
      (claim) => claim.status === 'Approved' || claim.status === 'Partially approved'
    )
  );

  readonly insuranceReceivable = computed(() =>
    sum(
      this.claims()
        .filter((claim) => claim.status !== 'Paid' && claim.status !== 'Rejected')
        .map((claim) => this.claimDue(claim))
    )
  );

  readonly creditExposure = computed(() =>
    sum(this.accounts().map((account) => account.balance))
  );

  readonly accountsNearLimit = computed(() =>
    this.accounts().filter((account) => this.creditState(account) !== 'ok')
  );

  readonly refillsDue = computed(() =>
    this.chronicMeds().filter((med) => daysUntil(med.nextRefill) <= 7)
  );

  payerById(id: string | null): Payer | undefined {
    return id ? this.payers().find((payer) => payer.id === id) : undefined;
  }

  accountById(id: string | null): CustomerAccount | undefined {
    return id ? this.accounts().find((account) => account.id === id) : undefined;
  }

  policyById(id: string | null): Policy | undefined {
    return id ? this.policies().find((policy) => policy.id === id) : undefined;
  }

  invoiceById(id: string | null): Invoice | undefined {
    return id ? this.invoices().find((invoice) => invoice.id === id) : undefined;
  }

  claimById(id: string | null): Claim | undefined {
    return id ? this.claims().find((claim) => claim.id === id) : undefined;
  }

  policiesFor(customerId: string): Policy[] {
    return this.policies().filter((policy) => policy.customerId === customerId);
  }

  claimsForInvoice(invoiceId: string): Claim[] {
    return this.claims().filter((claim) => claim.invoiceId === invoiceId);
  }

  paymentsFor(invoiceId: string): Payment[] {
    return this.payments()
      .filter(
        (payment) =>
          payment.invoiceId === invoiceId ||
          payment.appliedTo.some((line) => line.invoiceId === invoiceId)
      )
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  }

  paymentsForAccount(accountId: string): Payment[] {
    return this.payments()
      .filter((payment) => payment.accountId === accountId)
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  }

  invoicesForAccount(accountId: string): Invoice[] {
    return this.invoices().filter(
      (invoice) => invoice.customerId === accountId && invoice.onAccount
    );
  }

  accountOpenInvoiceBalance(accountId: string): number {
    return sum(
      this.invoicesForAccount(accountId).map((invoice) => this.invoiceBalance(invoice))
    );
  }

  chronicFor(accountId: string): ChronicMedication[] {
    return this.chronicMeds()
      .filter((med) => med.accountId === accountId)
      .sort((a, b) => a.nextRefill.localeCompare(b.nextRefill));
  }

  policiesForPayer(payerId: string): Policy[] {
    return this.policies().filter((policy) => policy.payerId === payerId);
  }

  claimsForPayer(payerId: string): Claim[] {
    return this.claims().filter(
      (claim) => claim.payerId === payerId && claim.status !== 'Paid' && claim.status !== 'Rejected'
    );
  }

  invoiceBalance(invoice: Invoice): number {
    if (invoice.balance !== undefined) return invoice.balance;
    if (invoice.voidedAt) return 0;
    return Math.max(invoice.patientDue - invoice.paid, 0);
  }

  taxOn(amount: number): number {
    return this.settings.taxOn(amount);
  }

  grossOf(amount: number): number {
    return this.settings.withTax(amount);
  }

  roundCustomerTotal(amount: number): number {
    return this.settings.roundMoney(amount);
  }

  get currencyLabel(): string {
    return this.settings.finance().currency;
  }

  formatCurrency(amount: number): string {
    return formatPrice(amount, this.currencyLabel);
  }

  invoiceStatus(invoice: Invoice): InvoiceStatus {
    if (invoice.status) return invoice.status;
    if (invoice.voidedAt) return 'Void';
    if (invoice.patientDue === 0) return 'Covered';
    if (this.invoiceBalance(invoice) === 0) return 'Paid';
    if (daysUntil(invoice.dueAt) < 0) return 'Overdue';
    if (invoice.onAccount) return invoice.paid > 0 ? 'Part paid' : 'On account';
    return invoice.paid > 0 ? 'Part paid' : 'Outstanding';
  }

  claimDue(claim: Claim): number {
    return claim.approved > 0 ? claim.approved : claim.claimed;
  }

  policyStatus(policy: Policy): PolicyStatus {
    if (daysUntil(policy.validUntil) < 0) return 'Expired';
    return policy.status;
  }

  policyUsage(policy: Policy): number {
    return policy.annualLimit > 0
      ? Math.min(Math.round((policy.usedAmount / policy.annualLimit) * 100), 100)
      : 0;
  }

  creditState(account: CustomerAccount): CreditState {
    if (account.creditLimit <= 0) return account.balance > 0 ? 'over' : 'ok';
    const used = account.balance / account.creditLimit;
    if (used >= 1) return 'over';
    if (used >= 0.8) return 'near';
    return 'ok';
  }

  availableCredit(account: CustomerAccount): number {
    return Math.max(account.creditLimit - account.balance, 0);
  }

  refillState(med: ChronicMedication): RefillState {
    const days = daysUntil(med.nextRefill);
    if (days <= 0) return 'overdue';
    if (days <= 7) return 'due';
    return 'upcoming';
  }

  refillHint(med: ChronicMedication): string {
    const days = daysUntil(med.nextRefill);
    if (days < 0) return `${Math.abs(days)} days overdue`;
    if (days === 0) return 'Due today';
    if (days === 1) return 'Due tomorrow';
    return `In ${days} days`;
  }

  claimCustomerName(claim: Claim): string {
    return this.invoiceById(claim.invoiceId)?.customerName ?? 'Unknown customer';
  }

  invoiceTone(status: InvoiceStatus): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
    switch (status) {
      case 'Paid':
      case 'Covered':
        return 'success';
      case 'Part paid':
        return 'warning';
      case 'Overdue':
      case 'Void':
        return 'danger';
      case 'On account':
        return 'info';
      default:
        return 'neutral';
    }
  }

  claimTone(status: ClaimStatus): 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'primary' {
    switch (status) {
      case 'Paid':
      case 'Approved':
        return 'success';
      case 'Partially approved':
        return 'warning';
      case 'Rejected':
        return 'danger';
      case 'In review':
        return 'info';
      case 'Submitted':
        return 'primary';
      default:
        return 'neutral';
    }
  }

  policyTone(status: PolicyStatus): 'success' | 'warning' | 'danger' {
    if (status === 'Verified') return 'success';
    return status === 'Pending' ? 'warning' : 'danger';
  }

  creditTone(state: CreditState): 'success' | 'warning' | 'danger' {
    if (state === 'ok') return 'success';
    return state === 'near' ? 'warning' : 'danger';
  }

  refillTone(state: RefillState): 'danger' | 'warning' | 'info' {
    if (state === 'overdue') return 'danger';
    return state === 'due' ? 'warning' : 'info';
  }

  sellableQty(medicineId: string): number {
    return this.inventory
      .batchesFor(medicineId)
      .filter((batch) => !batch.quarantined && batch.qty > 0 && daysUntil(batch.expiry) >= 0)
      .reduce((total, batch) => total + batch.qty, 0);
  }

  stockShortages(draft: InvoiceDraft): StockShortage[] {
    const required = this.requiredByMedicine(this.linesFromDraft(draft));
    const shortages: StockShortage[] = [];

    for (const [medicineId, qty] of required) {
      const sellable = this.sellableQty(medicineId);
      if (sellable >= qty) continue;
      const medicine = this.inventory.medicineById(medicineId);
      shortages.push({
        medicineId,
        name: medicine ? `${medicine.brand} ${medicine.strength}` : medicineId,
        required: qty,
        sellable
      });
    }

    return shortages;
  }

  private linesFromDraft(draft: InvoiceDraft): InvoiceLine[] {
    return draft.lines
      .map((line) => {
        const medicine = this.inventory.medicineById(line.medicineId);
        const qty = baseUnits(Math.round(line.qty), medicine, line.quantityUnit);
        if (!medicine || qty <= 0) return null;
        return { medicineId: medicine.id, qty, unitPrice: medicine.unitPrice };
      })
      .filter((line): line is InvoiceLine => line !== null);
  }

  private requiredByMedicine(lines: InvoiceLine[]): Map<string, number> {
    const required = new Map<string, number>();
    for (const line of lines) {
      required.set(line.medicineId, (required.get(line.medicineId) ?? 0) + line.qty);
    }
    return required;
  }

  voidBlockReason(invoice: Invoice): string | null {
    if (invoice.voidedAt) return 'Invoice is already void.';
    if (invoice.dispenseId) return 'Use the prescription return workflow for this invoice.';
    const netPaid = sum(this.paymentsFor(invoice.id).map((payment) => payment.amount));
    if (invoice.paid > 0 || netPaid > 0) {
      return 'Payments are recorded against this invoice — refund the receipt before voiding.';
    }
    const claim = this.claimsForInvoice(invoice.id).find(
      (item) => item.status !== 'Draft'
    );
    if (claim) {
      return `Claim ${claim.number} is ${claim.status.toLowerCase()} — void after it is rejected.`;
    }
    return null;
  }


  async addPayer(draft: PayerDraft): Promise<Payer | undefined> {
    const request: PayerRequest = { ...draft };
    const result = await this.state.save(this.api.post<PayerDto>('billing/payers', request),
      'Could not create the payer.', (item) => this.state.update((state) => ({ ...state, payers: upsert(state.payers, mapPayer(item)) })));
    return result && mapPayer(result);
  }

  async updatePayer(id: string, draft: PayerDraft): Promise<Payer | undefined> {
    const request: PayerRequest = { ...draft };
    const result = await this.state.save(this.api.put<PayerDto>(`billing/payers/${id}`, request),
      'Could not update the payer.', (item) => this.state.update((state) => ({ ...state, payers: upsert(state.payers, mapPayer(item)) })));
    return result && mapPayer(result);
  }

  async archivePayer(id: string): Promise<boolean> {
    return !!await this.state.save(this.api.post<PayerDto>(`billing/payers/${id}/archive`),
      'Could not archive the payer.', () => this.state.update((state) => ({
        ...state, payers: state.payers.filter((payer) => payer.id !== id)
      })));
  }

  async archiveAccount(id: string): Promise<boolean> {
    return !!await this.state.save(this.api.post<CustomerAccountDto>(`billing/accounts/${id}/archive`),
      'Could not archive the account.', () => this.state.update((state) => ({
        ...state, accounts: state.accounts.filter((account) => account.id !== id)
      })));
  }

  async addPolicy(draft: PolicyDraft): Promise<Policy | undefined> {
    const request: PolicyRequest = { ...draft };
    const result = await this.state.save(this.api.post<PolicyDto>('billing/policies', request),
      'Could not add the policy.', (item) => this.updatePolicy(item));
    return result && mapPolicy(result);
  }

  async verifyPolicy(id: string): Promise<boolean> {
    return !!await this.state.save(this.api.post<PolicyDto>(`billing/policies/${id}/verify`),
      'Could not verify the policy.', (item) => this.updatePolicy(item));
  }

  async addAccount(draft: AccountDraft): Promise<CustomerAccount | undefined> {
    const request: CustomerAccountRequest = { ...draft, patientId: null };
    const result = await this.state.save(this.api.post<CustomerAccountDto>('billing/accounts', request),
      'Could not create the account.', (item) => this.state.update((state) => ({ ...state, accounts: upsert(state.accounts, mapAccount(item)) })));
    return result && mapAccount(result);
  }

  /** Keeps the account's patient link: the update request replaces every field. */
  async updateAccount(id: string, draft: AccountDraft): Promise<CustomerAccount | undefined> {
    const request: CustomerAccountRequest = { ...draft, patientId: this.accountById(id)?.patientId ?? null };
    const result = await this.state.save(this.api.put<CustomerAccountDto>(`billing/accounts/${id}`, request),
      'Could not update the account.', (item) => this.state.update((state) => ({ ...state, accounts: upsert(state.accounts, mapAccount(item)) })));
    return result && mapAccount(result);
  }

  async addInvoice(draft: InvoiceDraft): Promise<Invoice | undefined> {
    const request: CreateInvoiceRequest = {
      discount: draft.discount ?? 0, discountReason: draft.discountReason?.trim() || null,
      branchId: this.state.user()?.branchId ?? null, customerId: draft.customerId || null,
      walkInName: draft.walkInName || null, payerId: draft.payerId || null,
      policyId: draft.policyId || null, onAccount: draft.onAccount, issuedAt: null, note: draft.note,
      lines: draft.lines.map(({ medicineId, qty, quantityUnit }) => ({ medicineId, quantity: qty, quantityUnit: quantityUnit ?? null }))
    };
    const result = await this.state.save(this.api.post<InvoiceDto>('billing/invoices', request),
      'Could not create the invoice.', (item) => this.refreshStockAndBilling(item));
    return result && mapInvoice(result);
  }

  async voidInvoice(id: string, reason = ''): Promise<Invoice | undefined> {
    const result = await this.state.save(this.api.post<InvoiceDto>(`billing/invoices/${id}/void`, { reason }),
      'Could not void the invoice.', (item) => this.refreshStockAndBilling(item));
    return result && mapInvoice(result);
  }

  recordInvoicePayment(id: string, draft: PaymentDraft): Promise<Payment | undefined> {
    return this.recordPayment(`billing/invoices/${id}/payments`, draft);
  }

  /** Returns recorded against the invoice most recently passed to `loadReturns`. */
  readonly invoiceReturns = signal<InvoiceReturnDto[]>([]);

  /** Counter-sale returns need a fully paid walk-in invoice without a payer or account. */
  returnBlockReason(invoice: Invoice): string | null {
    if (invoice.voidedAt) return 'Invoice is void.';
    if (invoice.dispenseId) return 'Use the prescription return workflow for this invoice.';
    if (invoice.onAccount || invoice.payerId || invoice.coverage > 0) {
      return 'Returns on insured or on-account invoices are not supported — void the invoice instead.';
    }
    if (invoice.paid <= 0 || this.invoiceBalance(invoice) > 0) return 'Settle the invoice before returning items.';
    return null;
  }

  async loadReturns(invoiceId: string): Promise<void> {
    this.invoiceReturns.set([]);
    await this.state.query(
      this.api.get<InvoiceReturnDto[]>(`billing/invoices/${invoiceId}/returns`),
      'Could not load returns.',
      (items) => this.invoiceReturns.set(items));
  }

  async recordReturn(invoiceId: string, request: CreateInvoiceReturnRequest): Promise<InvoiceReturnDto | undefined> {
    const result = await this.state.save(
      this.api.post<InvoiceReturnDto>(`billing/invoices/${invoiceId}/returns`, request),
      'Could not record the return.',
      async () => { await Promise.all([this.load(), this.inventory.load()]); });
    if (result) this.invoiceReturns.update((items) => [result, ...items]);
    return result;
  }

  /** A receipt can be refunded once, and only when it was taken directly against an invoice. */
  canRefund(payment: Payment): boolean {
    return payment.amount > 0 && !payment.refundedAt && !payment.refundOfPaymentId &&
      !!payment.invoiceId && !payment.accountId && !payment.claimId;
  }

  async refundPayment(id: string, reason: string): Promise<Payment | undefined> {
    const request: RefundPaymentRequest = { reason };
    const result = await this.state.save(this.api.post<PaymentDto>(`billing/payments/${id}/refund`, request),
      'Could not refund the payment.', () => this.load());
    return result && mapPayment(result);
  }

  recordAccountPayment(id: string, draft: PaymentDraft): Promise<Payment | undefined> {
    return this.recordPayment(`billing/accounts/${id}/payments`, draft);
  }

  async addChronicMedication(accountId: string, draft: ChronicDraft): Promise<ChronicMedication | undefined> {
    const request: ChronicMedicationRequest = { ...draft };
    const result = await this.state.save(
      this.api.post<ChronicMedicationDto>(`billing/accounts/${accountId}/chronic`, request),
      'Could not add the chronic medication.', (item) => this.updateChronic(item));
    return result && mapChronic(result);
  }

  async markRefilled(id: string): Promise<boolean> {
    return !!await this.state.save(this.api.post<ChronicMedicationDto>(`billing/chronic/${id}/refill`),
      'Could not record the refill.', (item) => this.updateChronic(item));
  }

  submitClaim(id: string): Promise<boolean> { return this.transitionClaim(id, 'submit'); }
  startClaimReview(id: string): Promise<boolean> { return this.transitionClaim(id, 'review'); }
  approveClaim(id: string, amount: number): Promise<boolean> { return this.transitionClaim(id, 'approve', { amount }); }
  rejectClaim(id: string): Promise<boolean> { return this.transitionClaim(id, 'reject'); }
  settleClaim(id: string): Promise<boolean> { return this.transitionClaim(id, 'settle'); }

  private async transitionClaim(id: string, action: string, body: unknown = null): Promise<boolean> {
    return !!await this.state.save(this.api.post<ClaimDto>(`billing/claims/${id}/${action}`, body),
      'Could not update the claim.', (item) => {
        this.state.update((state) => ({ ...state, claims: upsert(state.claims, mapClaim(item)) }));
        return this.load();
      });
  }

  private async recordPayment(path: string, draft: PaymentDraft): Promise<Payment | undefined> {
    const request: RecordPaymentRequest = { ...draft };
    const result = await this.state.save(this.api.post<PaymentDto>(path, request), 'Could not record payment.',
      (item) => {
        this.state.update((state) => ({ ...state, payments: upsert(state.payments, mapPayment(item)) }));
        return this.load();
      });
    return result && mapPayment(result);
  }

  private async refreshStockAndBilling(item: InvoiceDto): Promise<void> {
    this.state.update((state) => ({ ...state, invoices: upsert(state.invoices, mapInvoice(item)) }));
    await Promise.all([this.load(), this.inventory.load()]);
  }

  private updatePolicy(item: PolicyDto) {
    this.state.update((state) => ({ ...state, policies: upsert(state.policies, mapPolicy(item)) }));
  }

  private updateChronic(item: ChronicMedicationDto) {
    this.state.update((state) => ({ ...state, chronic: upsert(state.chronic, mapChronic(item)) }));
  }
}

function mapPayer(dto: PayerDto): Payer {
  return { ...dto, type: dto.type as PayerType };
}

function mapPolicy(dto: PolicyDto): Policy {
  return { ...dto, status: dto.verifiedAt ? 'Verified' : 'Pending' };
}

function mapClaim(dto: ClaimDto): Claim {
  return { ...dto, status: dto.status as ClaimStatus };
}

export function mapInvoice(dto: InvoiceDto): Invoice {
  return {
    ...dto, status: dto.status as InvoiceStatus,
    lines: dto.lines.map((line) => ({ ...line, qty: line.quantity })),
    stockTaken: dto.stockAllocations.map((line) => ({
      batchId: line.batchId, batchNo: line.batchNo, medicineId: line.medicineId,
      qty: line.quantity, returned: line.returnedQuantity ?? 0
    }))
  };
}

function mapPayment(dto: PaymentDto): Payment {
  return { ...dto, receivedBy: dto.receivedByName, appliedTo: dto.allocations, method: dto.method as PaymentMethod };
}

function mapAccount(dto: CustomerAccountDto): CustomerAccount {
  return { ...dto, type: dto.type as AccountType, patientId: dto.patientId ?? undefined };
}

function mapChronic(dto: ChronicMedicationDto): ChronicMedication {
  return { ...dto, lastRefilledAt: dto.lastRefilledAt ?? '' };
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
