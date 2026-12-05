import { focusRecord } from '../../../core/focus-record';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideClipboardCheck,
  LucideFileText,
  LucideSearch,
  LucideSend,
  LucideShieldCheck
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { BillingStore, Claim, ClaimStatus } from '../../../core/billing';
import { formatDate, formatMoney, formatStamp } from '../../../core/inventory';

type ClaimFilter = 'all' | ClaimStatus;

const CLAIM_FILTERS: ClaimStatus[] = [
  'Draft',
  'Submitted',
  'In review',
  'Approved',
  'Partially approved',
  'Rejected',
  'Paid'
];

@Component({
  selector: 'app-billing-claims',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideCheck,
    LucideClipboardCheck,
    LucideFileText,
    LucideSearch,
    LucideSend,
    LucideShieldCheck
  ],
  templateUrl: './claims.html',
  styleUrl: './claims.scss'
})
export class BillingClaimsComponent {
  readonly query = signal('');
  readonly statusFilter = signal<ClaimFilter>('all');
  readonly selectedClaimId = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly claimFilters = CLAIM_FILTERS;
  readonly formatMoney = formatMoney;
  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;

  approvalAmount = 0;
  approvalError = false;

  readonly counts = computed<Record<ClaimFilter, number>>(() => {
    const counts: Record<ClaimFilter, number> = {
      all: 0,
      Draft: 0,
      Submitted: 0,
      'In review': 0,
      Approved: 0,
      'Partially approved': 0,
      Rejected: 0,
      Paid: 0
    };

    for (const claim of this.store.claims()) {
      counts.all += 1;
      counts[claim.status] += 1;
    }

    return counts;
  });

  readonly rows = computed<Claim[]>(() => {
    const filter = this.statusFilter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .claims()
      .filter((claim) => {
        if (filter !== 'all' && claim.status !== filter) return false;
        if (!query) return true;
        const payer = this.store.payerById(claim.payerId);
        const invoice = this.store.invoiceById(claim.invoiceId);
        return [
          claim.number,
          this.store.claimCustomerName(claim),
          payer?.name ?? '',
          invoice?.number ?? '',
          claim.note
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });

  constructor(
    public store: BillingStore,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {
    focusRecord(this.route, 'claim', this.store.claims, (record) => this.select(record));
  }

  get selectedClaim(): Claim | undefined {
    return this.store.claimById(this.selectedClaimId());
  }

  get selectedPayerName(): string {
    const claim = this.selectedClaim;
    return claim ? this.store.payerById(claim.payerId)?.name ?? 'Unknown payer' : '';
  }

  get canApprove(): boolean {
    const claim = this.selectedClaim;
    return claim?.status === 'Submitted' || claim?.status === 'In review';
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  setStatusFilter(filter: ClaimFilter): void {
    this.statusFilter.set(filter);
  }

  customerName(claim: Claim): string {
    return this.store.claimCustomerName(claim);
  }

  payerName(claim: Claim): string {
    return this.store.payerById(claim.payerId)?.name ?? 'Unknown payer';
  }

  invoiceNumber(claim: Claim): string {
    return this.store.invoiceById(claim.invoiceId)?.number ?? '—';
  }

  policyLabel(claim: Claim): string {
    const policy = this.store.policyById(claim.policyId);
    return policy ? `${policy.number} · ${policy.plan}` : 'No policy linked';
  }

  select(claim: Claim): void {
    this.selectedClaimId.set(claim.id);
    this.approvalAmount = claim.claimed;
    this.approvalError = false;
  }

  view(claim: Claim): void {
    this.select(claim);
  }

  close(): void {
    this.selectedClaimId.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  openInvoice(): void {
    const claim = this.selectedClaim;
    if (!claim) return;
    this.close();
    this.router.navigate(['/billing/invoices'], {
      queryParams: { invoice: claim.invoiceId }
    });
  }

  async submitClaim(): Promise<void> {
    const claim = this.selectedClaim;
    if (!claim) return;
    if (await this.store.submitClaim(claim.id)) {
      this.notice.set(`${claim.number} submitted to ${this.payerName(claim)} for ${formatMoney(claim.claimed)}.`);
    }
  }

  async startReview(): Promise<void> {
    const claim = this.selectedClaim;
    if (!claim) return;
    if (await this.store.startClaimReview(claim.id)) {
      this.notice.set(`${claim.number} moved to payer review.`);
    }
  }

  onApprovalAmount(value: number): void {
    this.approvalAmount = Math.max(0, Math.round(Number(value) || 0));
  }

  async approve(): Promise<void> {
    const claim = this.selectedClaim;
    if (!claim) return;
    if (this.approvalAmount <= 0 || this.approvalAmount > claim.claimed) {
      this.approvalError = true;
      return;
    }
    if (!await this.store.approveClaim(claim.id, this.approvalAmount)) {
      this.approvalError = true;
      return;
    }

    this.approvalError = false;
    const partial = this.approvalAmount < claim.claimed;
    this.notice.set(
      `${claim.number} ${partial ? 'partially approved' : 'approved'} for ${formatMoney(
        this.approvalAmount
      )}.`
    );
  }

  async reject(): Promise<void> {
    const claim = this.selectedClaim;
    if (!claim) return;
    if (await this.store.rejectClaim(claim.id)) {
      this.notice.set(`${claim.number} rejected by ${this.payerName(claim)}.`);
    }
  }

  async settle(): Promise<void> {
    const claim = this.selectedClaim;
    if (!claim) return;
    if (await this.store.settleClaim(claim.id)) {
      this.notice.set(
        `${this.payerName(claim)} settled ${claim.number} — ${formatMoney(
          this.store.claimDue(claim)
        )} received.`
      );
    }
  }
}
