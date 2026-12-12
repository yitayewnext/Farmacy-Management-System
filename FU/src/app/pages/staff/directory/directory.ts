import { Component, computed, effect, inject, signal } from '@angular/core';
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
import { LoginHistoryComponent } from '../../../shared/components/login-history/login-history';
import { expiryHint, formatDate, formatMoney, formatStamp } from '../../../core/inventory';
import {
  CashShift,
  STAFF_ROLES,
  StaffAccess,
  StaffDetailsDraft,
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
    LoginHistoryComponent,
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
  readonly credential = signal<{ name: string; password: string } | null>(null);

  readonly roles = STAFF_ROLES;
  readonly branches = computed(() => this.store.branches().filter((branch) => branch.state === 'active'));
  readonly roleShort = ROLE_SHORT;
  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;
  readonly formatMoney = formatMoney;
  readonly expiryHint = expiryHint;

  addOpen = false;
  addSubmitted = false;
  draft: StaffDraft = this.emptyDraft();
  roleChoice: StaffRole = 'Dispensing Pharmacist / Cashier';
  details: StaffDetailsDraft = { name: '', phone: '', licenseNumber: '', licenseExpiresAt: '' };
  detailsError = '';
  branchChoice = '';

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
    let staffId = this.route.snapshot.queryParamMap.get('staff');
    effect(() => {
      if (!staffId) return;
      const member = this.store.staffById(staffId);
      if (member) {
        staffId = null;
        this.select(member);
      }
    });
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
    return this.draft.name.trim().length > 0
      && this.draft.phone.trim().length > 0
      && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.draft.email.trim())
      && (this.draft.role === 'Super Admin' || !!this.draft.branchId)
      && (!this.draft.licenseNumber.trim() || !!this.draft.licenseExpiresAt);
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
    this.branchChoice = member.branchId ?? '';
    this.details = {
      name: member.name, phone: member.phone,
      licenseNumber: member.licenseNumber, licenseExpiresAt: member.licenseExpiresAt?.slice(0, 10) ?? ''
    };
    this.detailsError = '';
  }

  get detailsChanged(): boolean {
    const member = this.selectedMember;
    if (!member) return false;
    return member.name !== this.details.name.trim() || member.phone !== this.details.phone.trim()
      || member.licenseNumber !== this.details.licenseNumber.trim()
      || (member.licenseExpiresAt?.slice(0, 10) ?? '') !== this.details.licenseExpiresAt;
  }

  async saveDetails(): Promise<void> {
    const member = this.selectedMember;
    if (!member) return;
    if (!this.details.name.trim()) {
      this.detailsError = 'Enter the staff member\'s name.';
      return;
    }
    if (this.details.licenseNumber.trim() && !this.details.licenseExpiresAt) {
      this.detailsError = 'Enter the licence expiry date with the licence number.';
      return;
    }
    this.detailsError = '';
    const updated = await this.store.updateDetails(member, this.details);
    if (updated) this.notice.set(`Details saved for ${updated.name}.`);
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

  async saveRole(): Promise<void> {
    const member = this.selectedMember;
    if (!member || (this.roleChoice !== 'Super Admin' && !this.branchChoice)) return;
    const updated = await this.store.updateRole(member, this.roleChoice, this.branchChoice || null);
    if (updated) this.notice.set(`Role and branch saved for ${updated.name}.`);
  }

  async toggleStatus(): Promise<void> {
    const member = this.selectedMember;
    if (!member) return;

    const status = member.status === 'Active' ? 'Suspended' : 'Active';
    const updated = await this.store.setStatus(member.id, status);
    if (updated) this.notice.set(`${updated.name} is now ${updated.status.toLowerCase()}.`);
  }

  async invite(): Promise<void> {
    const member = this.selectedMember;
    if (!member) return;
    const result = await this.store.invite(member.id);
    if (result) this.showAccess(result, `New access issued for ${result.staff.name}.`);
  }

  async renew(): Promise<void> {
    const member = this.selectedMember;
    if (!member) return;
    const updated = await this.store.renewLicense(member.id);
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
    this.store.actionError.set('');
    this.draft = this.emptyDraft();
    this.addSubmitted = false;
    this.addOpen = true;
  }

  closeAdd(): void {
    this.addOpen = false;
  }

  async saveStaff(): Promise<void> {
    if (!this.draftValid) {
      this.addSubmitted = true;
      return;
    }
    const result = await this.store.addStaff(this.draft);
    if (!result) return;

    this.addOpen = false;
    this.addSubmitted = false;
    this.showAccess(result, `Account created for ${result.staff.name}.`);
    if (!result.temporaryPassword) this.select(result.staff);
  }

  private showAccess(access: StaffAccess, done: string): void {
    const { staff, temporaryPassword, invitationSent } = access;
    this.notice.set(
      invitationSent === true ? `${done} An activation link was sent to ${staff.email}.`
        : invitationSent === false ? `${done} The activation email could not be sent. Open the profile and send it again.`
        : done
    );
    if (temporaryPassword) {
      // One drawer at a time: the password is only shown once.
      this.selectedId.set(null);
      this.credential.set({ name: staff.name, password: temporaryPassword });
    }
  }

  private emptyDraft(): StaffDraft {
    return {
      name: '',
      role: 'Dispensing Pharmacist / Cashier',
      branchId: this.branches()[0]?.id ?? '',
      phone: '',
      email: '',
      licenseNumber: '',
      licenseExpiresAt: '',
      note: ''
    };
  }
}
