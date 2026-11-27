import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  LucideAlertTriangle,
  LucideBadgeCheck,
  LucideCheck,
  LucideRefreshCw,
  LucideSearch,
  LucideShieldAlert,
  LucideUserPlus,
  LucideUsers
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { expiryHint, formatDate, formatMoney, formatStamp, isoDaysFromNow } from '../../../core/inventory';
import {
  BRANCHES,
  CashShift,
  STAFF_ROLES,
  StaffDraft,
  StaffMember,
  StaffRole,
  StaffStore
} from '../../../core/staff';

type RoleFilter = 'all' | StaffRole;

const ROLE_SHORT: Record<StaffRole, string> = {
  'Super Admin': 'Super Admin',
  'Chief Pharmacist': 'Chief',
  'Dispensing Pharmacist / Cashier': 'Dispensing',
  'Store Manager': 'Store'
};

@Component({
  selector: 'app-staff-directory',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideBadgeCheck,
    LucideCheck,
    LucideRefreshCw,
    LucideSearch,
    LucideShieldAlert,
    LucideUserPlus,
    LucideUsers
  ],
  templateUrl: './directory.html',
  styleUrl: './directory.scss'
})
export class StaffDirectoryComponent {
  readonly store = inject(StaffStore);

  readonly query = signal('');
  readonly roleFilter = signal<RoleFilter>('all');
  readonly selectedId = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly roles = STAFF_ROLES;
  readonly branches = BRANCHES;
  readonly roleShort = ROLE_SHORT;
  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;
  readonly formatMoney = formatMoney;
  readonly expiryHint = expiryHint;

  addOpen = false;
  addSubmitted = false;
  draft: StaffDraft = this.emptyDraft();
  roleChoice: StaffRole = 'Dispensing Pharmacist / Cashier';

  readonly counts = computed<Record<RoleFilter, number>>(() => {
    const counts: Record<RoleFilter, number> = {
      all: 0,
      'Super Admin': 0,
      'Chief Pharmacist': 0,
      'Dispensing Pharmacist / Cashier': 0,
      'Store Manager': 0
    };
    for (const member of this.store.staff()) {
      counts.all += 1;
      counts[member.role] += 1;
    }
    return counts;
  });

  readonly rows = computed<StaffMember[]>(() => {
    const filter = this.roleFilter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .staff()
      .filter((member) => {
        if (filter !== 'all' && member.role !== filter) return false;
        if (!query) return true;
        return [
          member.name,
          member.code,
          member.role,
          member.branch,
          member.phone,
          member.email,
          member.licenseNumber
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => {
        const rankA = this.store.roleByName(a.role)?.rank ?? 9;
        const rankB = this.store.roleByName(b.role)?.rank ?? 9;
        return rankA === rankB ? a.name.localeCompare(b.name) : rankA - rankB;
      });
  });

  constructor(private readonly route: ActivatedRoute) {
    const staffId = this.route.snapshot.queryParamMap.get('staff');
    if (staffId) {
      const member = this.store.staffById(staffId);
      if (member) this.select(member);
    }
  }

  get selectedMember(): StaffMember | undefined {
    return this.store.staffById(this.selectedId());
  }

  get selectedShifts(): CashShift[] {
    const member = this.selectedMember;
    return member ? this.store.shiftsForStaff(member.id).slice(0, 4) : [];
  }

  get selectedRoleRank(): number {
    const member = this.selectedMember;
    return member ? this.store.roleByName(member.role)?.rank ?? 0 : 0;
  }

  get selectedScope(): string {
    const member = this.selectedMember;
    return member ? this.store.roleByName(member.role)?.scope ?? '' : '';
  }

  get permissionCount(): number {
    const member = this.selectedMember;
    return member ? this.store.roleByName(member.role)?.permissions.length ?? 0 : 0;
  }

  get draftValid(): boolean {
    return this.draft.name.trim().length > 0 && this.draft.phone.trim().length > 0;
  }

  initials(name: string): string {
    return name
      .split(' ')
      .filter((part) => part.length > 0)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  setRoleFilter(filter: RoleFilter): void {
    this.roleFilter.set(filter);
  }

  select(member: StaffMember): void {
    this.selectedId.set(member.id);
    this.roleChoice = member.role;
  }

  view(member: StaffMember): void {
    this.select(member);
  }

  close(): void {
    this.selectedId.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  saveRole(): void {
    const member = this.selectedMember;
    if (!member || member.role === this.roleChoice) return;
    this.store.updateRole(member.id, this.roleChoice);
    const permissions = this.store.roleByName(this.roleChoice)?.permissions.length ?? 0;
    this.notice.set(
      `${member.name} moved to ${this.roleChoice} · ${permissions} permissions apply immediately.`
    );
  }

  toggleStatus(): void {
    const member = this.selectedMember;
    if (!member) return;

    if (member.status === 'Active') {
      this.store.setStatus(member.id, 'Suspended');
      this.notice.set(`${member.name} suspended — counters and the back office are locked out.`);
      return;
    }

    this.store.setStatus(member.id, 'Active');
    this.notice.set(`${member.name} reactivated — access restored at ${member.branch}.`);
  }

  renew(): void {
    const member = this.selectedMember;
    if (!member) return;
    const updated = this.store.renewLicense(member.id);
    if (!updated) return;
    this.notice.set(
      `${updated.licenseNumber} renewed to ${formatDate(updated.licenseExpiresAt)} · verified today.`
    );
  }

  shiftVariance(shift: CashShift): number {
    return this.store.shiftVariance(shift);
  }

  signedMoney(value: number): string {
    if (value === 0) return formatMoney(0);
    return `${value > 0 ? '+' : '−'}${formatMoney(Math.abs(value))}`;
  }

  openAdd(): void {
    this.draft = this.emptyDraft();
    this.addSubmitted = false;
    this.addOpen = true;
  }

  closeAdd(): void {
    this.addOpen = false;
  }

  saveStaff(): void {
    if (!this.draftValid) {
      this.addSubmitted = true;
      return;
    }
    if (this.draft.licenseNumber.trim() && !this.draft.licenseExpiresAt) {
      this.draft.licenseExpiresAt = isoDaysFromNow(365);
    }

    const member = this.store.addStaff(this.draft);
    if (!member) {
      this.addSubmitted = true;
      return;
    }

    this.addOpen = false;
    this.addSubmitted = false;
    this.notice.set(
      `${member.name} added as ${member.role} at ${member.branch} · invite sent to ${
        member.email || member.phone
      }.`
    );
    this.select(member);
  }

  private emptyDraft(): StaffDraft {
    return {
      name: '',
      role: 'Dispensing Pharmacist / Cashier',
      branch: 'Bole',
      phone: '',
      email: '',
      licenseNumber: '',
      licenseExpiresAt: '',
      note: ''
    };
  }
}
