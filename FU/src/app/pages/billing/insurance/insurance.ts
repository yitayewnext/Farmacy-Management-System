import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideIdCard,
  LucidePlus,
  LucideSearch,
  LucideShieldCheck
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  BillingStore,
  PAYER_TYPES,
  Payer,
  PayerDraft,
  Policy,
  PolicyDraft,
  PolicyStatus
} from '../../../core/billing';
import {
  expiryHint,
  formatDate,
  formatMoney,
  formatStamp,
  isoDaysFromNow
} from '../../../core/inventory';

type PolicyFilter = 'all' | PolicyStatus;

const POLICY_FILTERS: PolicyStatus[] = ['Pending', 'Verified', 'Expired'];

const STATUS_RANK: Record<PolicyStatus, number> = {
  Expired: 0,
  Pending: 1,
  Verified: 2
};

@Component({
  selector: 'app-billing-insurance',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideCheck,
    LucideIdCard,
    LucidePlus,
    LucideSearch,
    LucideShieldCheck
  ],
  templateUrl: './insurance.html',
  styleUrl: './insurance.scss'
})
export class BillingInsuranceComponent {
  readonly query = signal('');
  readonly policyFilter = signal<PolicyFilter>('all');
  readonly selectedPolicyId = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly policyFilters = POLICY_FILTERS;
  readonly payerTypes = PAYER_TYPES;
  readonly formatMoney = formatMoney;
  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;
  readonly expiryHint = expiryHint;

  payerOpen = false;
  payerSubmitted = false;
  payerDraft: PayerDraft = this.emptyPayerDraft();

  policyOpen = false;
  policySubmitted = false;
  policyDraft: PolicyDraft = this.emptyPolicyDraft();

  readonly counts = computed<Record<PolicyFilter, number>>(() => {
    const counts: Record<PolicyFilter, number> = {
      all: 0,
      Pending: 0,
      Verified: 0,
      Expired: 0
    };

    for (const policy of this.store.policies()) {
      counts.all += 1;
      counts[this.store.policyStatus(policy)] += 1;
    }

    return counts;
  });

  readonly rows = computed<Policy[]>(() => {
    const filter = this.policyFilter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .policies()
      .filter((policy) => {
        if (filter !== 'all' && this.store.policyStatus(policy) !== filter) return false;
        if (!query) return true;
        const account = this.store.accountById(policy.customerId);
        const payer = this.store.payerById(policy.payerId);
        return [
          policy.number,
          policy.memberId,
          policy.plan,
          account?.name ?? '',
          account?.code ?? '',
          payer?.name ?? '',
          payer?.code ?? ''
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => {
        const rank =
          STATUS_RANK[this.store.policyStatus(a)] - STATUS_RANK[this.store.policyStatus(b)];
        return rank !== 0 ? rank : a.validUntil.localeCompare(b.validUntil);
      });
  });

  constructor(
    public store: BillingStore,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {
    const policyId = this.route.snapshot.queryParamMap.get('policy');
    if (policyId) {
      const policy = this.store.policyById(policyId);
      if (policy) this.selectedPolicyId.set(policy.id);
    }
  }

  get selectedPolicy(): Policy | undefined {
    return this.store.policyById(this.selectedPolicyId());
  }

  get selectedCustomer(): string {
    const policy = this.selectedPolicy;
    return policy
      ? this.store.accountById(policy.customerId)?.name ?? 'Unknown customer'
      : '';
  }

  get selectedPayerName(): string {
    const policy = this.selectedPolicy;
    return policy ? this.store.payerById(policy.payerId)?.name ?? 'Unknown payer' : '';
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  setPolicyFilter(filter: PolicyFilter): void {
    this.policyFilter.set(filter);
  }

  customerName(policy: Policy): string {
    return this.store.accountById(policy.customerId)?.name ?? 'Unknown customer';
  }

  customerCode(policy: Policy): string {
    return this.store.accountById(policy.customerId)?.code ?? '—';
  }

  payerName(policy: Policy): string {
    return this.store.payerById(policy.payerId)?.name ?? 'Unknown payer';
  }

  status(policy: Policy): PolicyStatus {
    return this.store.policyStatus(policy);
  }

  usage(policy: Policy): number {
    return this.store.policyUsage(policy);
  }

  usageTone(policy: Policy): 'low' | 'mid' | 'high' {
    const usage = this.store.policyUsage(policy);
    if (usage >= 85) return 'high';
    if (usage >= 60) return 'mid';
    return 'low';
  }

  payerPolicies(payer: Payer): number {
    return this.store.policiesForPayer(payer.id).length;
  }

  payerOpenClaims(payer: Payer): number {
    return this.store.claimsForPayer(payer.id).length;
  }

  payerReceivable(payer: Payer): number {
    return this.store
      .claimsForPayer(payer.id)
      .reduce((total, claim) => total + this.store.claimDue(claim), 0);
  }

  viewPolicy(policy: Policy): void {
    this.selectedPolicyId.set(policy.id);
  }

  closePolicy(): void {
    this.selectedPolicyId.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  async quickVerify(policy: Policy): Promise<void> {
    const wasExpired = this.store.policyStatus(policy) === 'Expired';
    if (!await this.store.verifyPolicy(policy.id)) return;
    this.notice.set(
      wasExpired
        ? `${policy.number} renewed for 12 months — coverage reactivated for ${this.customerName(
            policy
          )}.`
        : `${policy.number} verified for ${this.customerName(policy)} — coverage applies to new invoices.`
    );
  }

  verifySelected(): void {
    const policy = this.selectedPolicy;
    if (!policy) return;
    this.quickVerify(policy);
  }

  startInvoice(): void {
    const policy = this.selectedPolicy;
    if (!policy) return;
    this.closePolicy();
    this.router.navigate(['/billing/invoices'], {
      queryParams: { new: 1, customer: policy.customerId }
    });
  }

  openNewPolicy(): void {
    this.policyDraft = this.emptyPolicyDraft();
    this.policySubmitted = false;
    this.policyOpen = true;
  }

  closeNewPolicy(): void {
    this.policyOpen = false;
  }

  onPolicyCustomer(customerId: string): void {
    this.policyDraft.customerId = customerId;
    const policy = this.store.policiesFor(customerId)[0];
    if (policy) {
      this.policyDraft.payerId = policy.payerId;
      this.policyDraft.copay = policy.copay;
    }
  }

  onPolicyPayer(payerId: string): void {
    this.policyDraft.payerId = payerId;
    const payer = this.store.payerById(payerId);
    if (payer) this.policyDraft.copay = payer.defaultCopay;
  }

  async savePolicy(): Promise<void> {
    const policy = await this.store.addPolicy(this.policyDraft);
    if (!policy) {
      this.policySubmitted = true;
      return;
    }

    this.policyOpen = false;
    this.policySubmitted = false;
    this.notice.set(
      `${policy.number} added for ${this.customerName(policy)} — verify eligibility before billing.`
    );
    this.selectedPolicyId.set(policy.id);
  }

  /** Set while the payer drawer edits an existing partner instead of adding one. */
  editingPayerId: string | null = null;

  openNewPayer(): void {
    this.editingPayerId = null;
    this.payerDraft = this.emptyPayerDraft();
    this.payerSubmitted = false;
    this.payerOpen = true;
  }

  openEditPayer(payer: Payer): void {
    this.editingPayerId = payer.id;
    this.payerDraft = {
      name: payer.name, type: payer.type, contactPerson: payer.contactPerson, phone: payer.phone,
      email: payer.email, defaultCopay: payer.defaultCopay, settlementDays: payer.settlementDays, notes: payer.notes
    };
    this.payerSubmitted = false;
    this.payerOpen = true;
  }

  closeNewPayer(): void {
    this.payerOpen = false;
    this.confirmArchivePayer = false;
  }

  confirmArchivePayer = false;

  async archivePayer(): Promise<void> {
    const id = this.editingPayerId;
    if (!id) return;
    if (!this.confirmArchivePayer) {
      this.confirmArchivePayer = true;
      return;
    }
    const name = this.payerDraft.name;
    this.confirmArchivePayer = false;
    if (!(await this.store.archivePayer(id))) return;
    this.payerOpen = false;
    this.editingPayerId = null;
    this.notice.set(`${name} archived — it can no longer be chosen on new invoices.`);
  }

  async savePayer(): Promise<void> {
    const editing = this.editingPayerId;
    const payer = editing
      ? await this.store.updatePayer(editing, this.payerDraft)
      : await this.store.addPayer(this.payerDraft);
    if (!payer) {
      this.payerSubmitted = true;
      return;
    }

    this.payerOpen = false;
    this.payerSubmitted = false;
    this.editingPayerId = null;
    this.notice.set(editing
      ? `${payer.name} updated — new invoices use ${payer.defaultCopay}% payer coverage.`
      : `${payer.name} added to the payer panel at ${payer.defaultCopay}% payer coverage.`);
  }

  private emptyPayerDraft(): PayerDraft {
    return {
      name: '',
      type: 'Insurer',
      contactPerson: '',
      phone: '',
      email: '',
      defaultCopay: 20,
      settlementDays: 30,
      notes: ''
    };
  }

  private emptyPolicyDraft(): PolicyDraft {
    return {
      customerId: '',
      payerId: '',
      plan: '',
      memberId: '',
      copay: 20,
      annualLimit: 30000,
      validUntil: isoDaysFromNow(365),
      note: ''
    };
  }
}
