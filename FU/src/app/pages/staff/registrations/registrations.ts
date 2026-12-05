import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideRefreshCw,
  LucideSearch,
  LucideUserCheck,
  LucideUserX,
  LucideX
} from '@lucide/angular';
import { BadgeComponent, BadgeVariant } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { formatDate, formatStamp } from '../../../core/inventory';
import type { RegistrationSummary } from '../../../core/api/auth.models';
import {
  ROLE_OPTIONS,
  RegistrationStatus,
  RegistrationStore,
  RoleCode,
  initialsOf
} from '../../../core/registrations';

type DecisionMode = 'approve' | 'reject';

const STATUS_FILTERS: RegistrationStatus[] = ['all', 'Pending', 'Approved', 'Rejected'];

@Component({
  selector: 'app-staff-registrations',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideCheck,
    LucideRefreshCw,
    LucideSearch,
    LucideUserCheck,
    LucideUserX,
    LucideX
  ],
  templateUrl: './registrations.html',
  styleUrl: './registrations.scss'
})
export class StaffRegistrationsComponent {
  readonly store = inject(RegistrationStore);

  readonly query = signal('');
  readonly filter = signal<RegistrationStatus>('Pending');
  readonly notice = signal<string | null>(null);

  readonly statusFilters = STATUS_FILTERS;
  readonly roles = ROLE_OPTIONS;
  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;
  readonly initials = initialsOf;

  /** Registration currently under review. */
  readonly selectedId = signal<string | null>(null);
  readonly mode = signal<DecisionMode>('approve');
  readonly submitting = signal(false);
  readonly decisionError = signal('');

  roleCode: RoleCode = 'DispensingPharmacist';
  branchId = '';
  temporaryPassword = '';
  reason = '';

  constructor() {
    this.store.load();
    this.store.loadBranches();
  }

  readonly counts = computed<Record<RegistrationStatus, number>>(() => {
    const counts: Record<RegistrationStatus, number> = {
      all: 0,
      Pending: 0,
      Approved: 0,
      Rejected: 0
    };
    for (const item of this.store.registrations()) {
      counts.all += 1;
      const status = normaliseStatus(item.status);
      if (status) counts[status] += 1;
    }
    return counts;
  });

  readonly rows = computed<RegistrationSummary[]>(() => {
    const filter = this.filter();
    const query = this.query().trim().toLowerCase();

    return this.store.registrations().filter((item) => {
      if (filter !== 'all' && normaliseStatus(item.status) !== filter) return false;
      if (!query) return true;
      return [item.fullName, item.email, item.phone]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  });

  readonly selected = computed<RegistrationSummary | null>(() => {
    const id = this.selectedId();
    if (!id) return null;
    return this.store.registrations().find((item) => item.id === id) ?? null;
  });

  readonly canApprove = computed(() => this.selected()?.status === 'Pending');

  readonly branchRequired = computed(() => this.roleCode !== 'SuperAdmin');

  readonly passwordValid = computed(() => this.temporaryPassword.length >= 8);

  readonly approveValid = computed(
    () => this.passwordValid() && (!this.branchRequired() || !!this.branchId)
  );

  setQuery(value: string): void {
    this.query.set(value);
  }

  setFilter(filter: RegistrationStatus): void {
    this.filter.set(filter);
  }

  refresh(): void {
    this.store.load(true);
    this.store.loadBranches();
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  /** Opens the review drawer for a pending request. */
  review(item: RegistrationSummary): void {
    if (item.status !== 'Pending') return;
    this.open(item, 'approve');
  }

  approve(item: RegistrationSummary): void {
    this.open(item, 'approve');
  }

  reject(item: RegistrationSummary): void {
    this.open(item, 'reject');
  }

  setMode(mode: DecisionMode): void {
    this.mode.set(mode);
    this.decisionError.set('');
  }

  close(): void {
    this.selectedId.set(null);
    this.submitting.set(false);
    this.decisionError.set('');
    this.resetDraft();
  }

  confirm(): void {
    const item = this.selected();
    if (!item || this.submitting()) return;

    this.decisionError.set('');

    if (this.mode() === 'approve') {
      if (!this.passwordValid()) {
        this.decisionError.set('Set a temporary password of at least 8 characters.');
        return;
      }
      if (this.branchRequired() && !this.branchId) {
        this.decisionError.set('Choose a branch for this staff member.');
        return;
      }
    }

    this.submitting.set(true);
    const approve = this.mode() === 'approve';

    this.store
      .decide(item.id, {
        approve,
        roleCode: approve ? this.roleCode : null,
        branchId: approve && this.branchRequired() ? this.branchId : null,
        temporaryPassword: approve ? this.temporaryPassword : null,
        reason: this.reason.trim() || null
      })
      .subscribe((result) => {
        this.submitting.set(false);

        if (!result.ok) {
          this.decisionError.set(result.message);
          return;
        }

        this.notice.set(
          approve
            ? `${result.registration.fullName} was added as ${roleLabel(this.roleCode)}. Share the temporary password — they can change it after signing in.`
            : `${result.registration.fullName}'s request was rejected.`
        );
        this.close();
      });
  }

  statusVariant(status: string): BadgeVariant {
    switch (normaliseStatus(status)) {
      case 'Approved':
        return 'success';
      case 'Rejected':
        return 'danger';
      case 'Pending':
        return 'warning';
      default:
        return 'neutral';
    }
  }

  roleLabel(code: string): string {
    return roleLabel(code);
  }

  private open(item: RegistrationSummary, mode: DecisionMode): void {
    this.selectedId.set(item.id);
    this.mode.set(mode);
    this.decisionError.set('');
    this.reason = '';
    this.temporaryPassword = '';
    this.roleCode = 'DispensingPharmacist';
    this.branchId = this.store.assignableBranches()[0]?.id ?? '';
  }

  private resetDraft(): void {
    this.reason = '';
    this.temporaryPassword = '';
    this.roleCode = 'DispensingPharmacist';
    this.branchId = '';
  }
}

function normaliseStatus(status: string): Exclude<RegistrationStatus, 'all'> | null {
  const value = status?.toLowerCase();
  if (value === 'pending') return 'Pending';
  if (value === 'approved') return 'Approved';
  if (value === 'rejected') return 'Rejected';
  return null;
}

function roleLabel(code: string): string {
  return ROLE_OPTIONS.find((role) => role.code === code)?.label ?? code;
}
