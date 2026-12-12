import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom, forkJoin } from 'rxjs';
import type { BadgeVariant } from '../shared/components/badge/badge';
import { daysUntil } from './inventory';
import { ApiClient } from './api/api-client';
import { ApiProblem } from './api/api-problem';
import { ApiSessionStore } from './api/api-session';
import type {
  BranchDto, CloseShiftRequest, CreateStaffRequest, OpenShiftRequest, RoleDto,
  SetRolePermissionsRequest, SetStaffStatusRequest, ShiftDto, StaffCreatedDto, StaffDto,
  UpdateStaffRequest
} from './api/generated.models';

const DRAWER_TOLERANCE = 20;
const LICENSE_WARNING_DAYS = 60;

export type StaffRole =
  | 'Super Admin'
  | 'Chief Pharmacist'
  | 'Dispensing Pharmacist / Cashier'
  | 'Store Manager';

export const STAFF_ROLES: StaffRole[] = [
  'Super Admin',
  'Chief Pharmacist',
  'Dispensing Pharmacist / Cashier',
  'Store Manager'
];

export const STAFF_ROLE_CODES: Record<StaffRole, string> = {
  'Super Admin': 'SuperAdmin',
  'Chief Pharmacist': 'ChiefPharmacist',
  'Dispensing Pharmacist / Cashier': 'DispensingPharmacist',
  'Store Manager': 'StoreManager'
};

export type StaffStatus = 'Active' | 'Suspended' | 'Invited';

export type LicenseState = 'Valid' | 'Expiring' | 'Expired';

export type ShiftStatus = 'Open' | 'Balanced' | 'Variance';

/** Permission codes mirror `FFS.Shared.Constants.SystemPermissions` on the API. */
export type Permission =
  | 'settings.manage'
  | 'staff.manage'
  | 'branches.manage'
  | 'reports.financial'
  | 'audit.export'
  | 'prescriptions.verify'
  | 'controlled.oversee'
  | 'drugs.add'
  | 'adjustments.approve'
  | 'grn.receive'
  | 'orders.raise'
  | 'stock.audit'
  | 'pos.sales'
  | 'billing.discount'
  | 'drawer.manage'
  | 'refunds.record';

export const PERMISSION_LABELS: Record<Permission, string> = {
  'settings.manage': 'Manage system settings',
  'staff.manage': 'Manage staff & roles',
  'branches.manage': 'Manage branches',
  'reports.financial': 'View financial reports',
  'audit.export': 'Export audit logs',
  'prescriptions.verify': 'Verify prescriptions',
  'controlled.oversee': 'Oversee controlled drugs',
  'drugs.add': 'Add new drug items',
  'adjustments.approve': 'Approve stock adjustments',
  'grn.receive': 'Receive GRN',
  'orders.raise': 'Raise supplier orders',
  'stock.audit': 'Audit stock counts',
  'pos.sales': 'Process POS sales',
  'billing.discount': 'Apply invoice discounts',
  'drawer.manage': 'Open / close drawer',
  'refunds.record': 'Record refunds'
};

export function isPermission(value: string): value is Permission {
  return value in PERMISSION_LABELS;
}

export interface PermissionGroup {
  title: string;
  permissions: Permission[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    title: 'System & oversight',
    permissions: [
      'settings.manage',
      'staff.manage',
      'branches.manage',
      'reports.financial',
      'audit.export'
    ]
  },
  {
    title: 'Clinical',
    permissions: ['prescriptions.verify', 'controlled.oversee', 'drugs.add', 'adjustments.approve']
  },
  {
    title: 'Stock & supply',
    permissions: ['grn.receive', 'orders.raise', 'stock.audit']
  },
  {
    title: 'Counter & cash',
    permissions: ['pos.sales', 'billing.discount', 'drawer.manage', 'refunds.record']
  }
];

export interface StaffDetailsDraft {
  name: string;
  phone: string;
  licenseNumber: string;
  licenseExpiresAt: string;
}

export interface StaffMember {
  id: string;
  code: string;
  name: string;
  role: StaffRole;
  branch: string;
  branchId: string | null;
  phone: string;
  email: string;
  status: StaffStatus;
  licenseNumber: string;
  licenseExpiresAt: string;
  licenseVerifiedAt: string;
  pinSetAt: string | null;
  lastActiveAt: string | null;
  startedAt: string;
  note: string;
}

export interface RoleDefinition {
  role: StaffRole;
  rank: number;
  scope: string;
  description: string;
  permissions: Permission[];
  code: string;
  editable: boolean;
}

export interface CashShift {
  id: string;
  number: string;
  staffId: string;
  staffName?: string;
  branch: string;
  expected?: number;
  variance?: number | null;
  status?: ShiftStatus;
  openedAt: string;
  closedAt: string | null;
  openingFloat: number;
  cashSales: number;
  cardSales: number;
  mobileSales: number;
  payouts: number;
  countedCash: number | null;
  note: string;
}

export interface StaffAccess {
  staff: StaffMember;
  temporaryPassword: string | null;
  /** True when the activation email was sent, false when sending failed, null when none was due. */
  invitationSent: boolean | null;
}

export interface StaffDraft {
  name: string;
  role: StaffRole;
  branchId: string;
  phone: string;
  email: string;
  licenseNumber: string;
  licenseExpiresAt: string;
  note: string;
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(iso));
}

function isToday(iso: string | null): boolean {
  if (!iso) return false;
  const date = new Date(iso);
  const today = new Date();
  return (
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
  );
}

export function licenseState(expiresAt: string): LicenseState {
  const days = daysUntil(expiresAt);
  if (days < 0) return 'Expired';
  if (days <= LICENSE_WARNING_DAYS) return 'Expiring';
  return 'Valid';
}

function sum(list: number[]): number {
  return list.reduce((total, value) => total + value, 0);
}

@Injectable({ providedIn: 'root' })
export class StaffStore {
  private readonly injector = inject(Injector);
  private readonly session = inject(ApiSessionStore);
  private readonly viewerId = signal<string | null>(null);
  private readonly staffState = signal<StaffMember[]>([]);
  private readonly rolesState = signal<RoleDefinition[]>([]);
  private readonly shiftsState = signal<CashShift[]>([]);
  private readonly branchesState = signal<BranchDto[]>([]);
  private readonly sameViewer = computed(() => this.viewerId() === (this.session.user()?.id ?? null));
  readonly staff = computed(() => this.sameViewer() ? this.staffState() : []);
  readonly roles = computed(() => this.sameViewer() ? this.rolesState() : []);
  readonly shifts = computed(() => this.sameViewer() ? this.shiftsState() : []);
  readonly branches = computed(() => this.sameViewer() ? this.branchesState() : []);
  readonly loading = signal(false);
  readonly loadingShifts = signal(false);
  readonly busy = signal(false);
  readonly loadError = signal('');
  readonly shiftError = signal('');
  readonly actionError = signal('');

  readonly permissionGroups = PERMISSION_GROUPS;

  readonly activeStaff = computed(() => this.staff().filter((member) => member.status === 'Active'));
  readonly suspendedStaff = computed(() =>
    this.staff().filter((member) => member.status === 'Suspended')
  );
  readonly invitedStaff = computed(() =>
    this.staff().filter((member) => member.status === 'Invited')
  );

  readonly openShifts = computed(() => this.shifts().filter((shift) => !shift.closedAt));
  readonly openFloat = computed(() => sum(this.openShifts().map((shift) => shift.openingFloat)));

  readonly shiftsToday = computed(() => this.shifts().filter((shift) => isToday(shift.openedAt)));
  readonly salesToday = computed(() =>
    sum(this.shiftsToday().map((shift) => this.shiftSales(shift)))
  );
  readonly closedToday = computed(() =>
    this.shifts().filter((shift) => isToday(shift.closedAt))
  );
  readonly varianceToday = computed(() =>
    sum(this.closedToday().map((shift) => Math.abs(this.shiftVariance(shift))))
  );
  readonly varianceShiftsToday = computed(
    () => this.closedToday().filter((shift) => this.shiftStatus(shift) === 'Variance').length
  );

  readonly licenses = computed(() =>
    this.staff().filter((member) => member.licenseNumber.length > 0)
  );
  readonly expiringLicenses = computed(() =>
    this.licenses().filter((member) => this.licenseState(member) === 'Expiring')
  );
  readonly expiredLicenses = computed(() =>
    this.licenses().filter((member) => this.licenseState(member) === 'Expired')
  );
  readonly licensesDue = computed(
    () => this.expiringLicenses().length + this.expiredLicenses().length
  );

  staffById(id: string | null): StaffMember | undefined {
    return id ? this.staff().find((member) => member.id === id) : undefined;
  }

  roleByName(role: StaffRole): RoleDefinition | undefined {
    return this.roles().find((definition) => definition.role === role);
  }

  roleMembers(role: StaffRole): number {
    return this.staff().filter((member) => member.role === role).length;
  }

  shiftsForStaff(staffId: string): CashShift[] {
    return this.shifts()
      .filter((shift) => shift.staffId === staffId)
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  }

  shiftStaff(shift: CashShift): StaffMember | undefined {
    return this.staffById(shift.staffId);
  }

  shiftSales(shift: CashShift): number {
    return shift.cashSales + shift.cardSales + shift.mobileSales;
  }

  shiftExpected(shift: CashShift): number {
    return shift.expected ?? shift.openingFloat + shift.cashSales - shift.payouts;
  }

  shiftVariance(shift: CashShift): number {
    return shift.variance ?? (shift.countedCash ?? 0) - this.shiftExpected(shift);
  }

  shiftStatus(shift: CashShift): ShiftStatus {
    if (shift.status) return shift.status;
    if (!shift.closedAt) return 'Open';
    return Math.abs(this.shiftVariance(shift)) > DRAWER_TOLERANCE ? 'Variance' : 'Balanced';
  }

  licenseState(member: StaffMember): LicenseState {
    if (!member.licenseNumber) return 'Valid';
    return licenseState(member.licenseExpiresAt);
  }

  staffTone(status: StaffStatus): BadgeVariant {
    if (status === 'Active') return 'success';
    if (status === 'Suspended') return 'danger';
    return 'warning';
  }

  licenseTone(state: LicenseState): BadgeVariant {
    if (state === 'Valid') return 'success';
    if (state === 'Expiring') return 'warning';
    return 'danger';
  }

  shiftTone(status: ShiftStatus): BadgeVariant {
    if (status === 'Balanced') return 'success';
    if (status === 'Open') return 'info';
    return 'danger';
  }

  async load(): Promise<void> {
    const userId = this.selectViewer();
    if (!userId || this.loading()) return;
    this.loading.set(true);
    this.loadError.set('');
    try {
      const { staff, roles, branches } = await firstValueFrom(forkJoin({
        staff: this.api.allPages<StaffDto>('staff'),
        roles: this.api.get<RoleDto[]>('roles'),
        branches: this.api.get<BranchDto[]>('branches')
      }));
      if (this.session.user()?.id !== userId) return;
      this.staffState.set(staff.map(mapStaff));
      this.rolesState.set(roles.map(mapRole));
      this.branchesState.set(branches);
    } catch (error) {
      this.loadError.set(message(error, 'Could not load staff and roles.'));
    } finally {
      this.loading.set(false);
    }
  }

  async loadShifts(): Promise<void> {
    const userId = this.selectViewer();
    if (!userId || this.loadingShifts()) return;
    this.loadingShifts.set(true);
    this.shiftError.set('');
    try {
      const shifts = await firstValueFrom(this.api.allPages<ShiftDto>('shifts'));
      if (this.session.user()?.id === userId) this.shiftsState.set(shifts.map(mapShift));
    } catch (error) {
      this.shiftError.set(message(error, 'Could not load cash drawer shifts.'));
    } finally {
      this.loadingShifts.set(false);
    }
  }

  togglePermission(role: StaffRole, permission: Permission): Promise<RoleDefinition | null> {
    const definition = this.roleByName(role);
    if (!definition?.editable) return Promise.resolve(null);
    const { permissions } = definition;
    const request: SetRolePermissionsRequest = {
      permissions: permissions.includes(permission)
        ? permissions.filter((code) => code !== permission)
        : [...permissions, permission]
    };
    return this.mutate(
      this.api.put<RoleDto>(`roles/${definition.code}/permissions`, request),
      (dto) => {
        const updated = mapRole(dto);
        this.rolesState.update((items) => items.map((item) => item.code === dto.code ? updated : item));
        return updated;
      }
    );
  }

  addStaff(draft: StaffDraft): Promise<StaffAccess | null> {
    const request: CreateStaffRequest = {
      name: draft.name.trim(),
      email: draft.email.trim(),
      phone: draft.phone.trim(),
      roleCode: STAFF_ROLE_CODES[draft.role],
      branchId: draft.branchId || null,
      licenseNumber: draft.licenseNumber.trim() || null,
      licenseExpiresAt: draft.licenseExpiresAt || null,
      note: draft.note.trim() || null,
      temporaryPassword: null
    };
    return this.mutate(this.api.post<StaffCreatedDto>('staff', request), (created) => this.saveAccess(created));
  }

  /** Sends a new activation link, or returns a temporary password when the server has no email. */
  invite(staffId: string): Promise<StaffAccess | null> {
    return this.mutate(
      this.api.post<StaffCreatedDto>(`staff/${staffId}/invitation`), (created) => this.saveAccess(created));
  }

  updateRole(member: StaffMember, role: StaffRole, branchId: string | null): Promise<StaffMember | null> {
    const { name, email, phone, licenseNumber, licenseExpiresAt, note } = member;
    const request: UpdateStaffRequest = {
      name, email, phone, branchId, note,
      roleCode: STAFF_ROLE_CODES[role],
      licenseNumber: licenseNumber || null,
      licenseExpiresAt: licenseExpiresAt || null
    };
    return this.mutate(this.api.put<StaffDto>(`staff/${member.id}`, request), (dto) => this.saveStaff(dto));
  }

  /** Saves name, phone and licence details while keeping the member's role and branch. */
  updateDetails(member: StaffMember, details: StaffDetailsDraft): Promise<StaffMember | null> {
    const request: UpdateStaffRequest = {
      name: details.name.trim(), email: member.email, phone: details.phone.trim(),
      branchId: member.branchId ?? null, note: member.note,
      roleCode: STAFF_ROLE_CODES[member.role],
      licenseNumber: details.licenseNumber.trim() || null,
      licenseExpiresAt: details.licenseExpiresAt || null
    };
    return this.mutate(this.api.put<StaffDto>(`staff/${member.id}`, request), (dto) => this.saveStaff(dto));
  }

  setStatus(staffId: string, status: StaffStatus): Promise<StaffMember | null> {
    const request: SetStaffStatusRequest = { status };
    return this.mutate(this.api.post<StaffDto>(`staff/${staffId}/status`, request), (dto) => this.saveStaff(dto));
  }

  renewLicense(staffId: string): Promise<StaffMember | null> {
    return this.mutate(this.api.post<StaffDto>(`staff/${staffId}/renew-license`), (dto) => this.saveStaff(dto));
  }

  openShift(request: OpenShiftRequest): Promise<CashShift | null> {
    return this.mutate(this.api.post<ShiftDto>('shifts', request), (dto) => this.saveShift(dto));
  }

  reconcileShift(shiftId: string, countedCash: number, note: string): Promise<CashShift | null> {
    const request: CloseShiftRequest = { countedCash, note: note.trim() || null };
    return this.mutate(this.api.post<ShiftDto>(`shifts/${shiftId}/close`, request), (dto) => this.saveShift(dto));
  }

  private get api(): ApiClient {
    return this.injector.get(ApiClient);
  }

  private selectViewer(): string | null {
    const userId = this.session.user()?.id ?? null;
    if (this.viewerId() !== userId) {
      this.staffState.set([]);
      this.rolesState.set([]);
      this.shiftsState.set([]);
      this.branchesState.set([]);
      this.viewerId.set(userId);
    }
    return userId;
  }

  private async mutate<T, R>(request: Observable<T>, update: (dto: T) => R): Promise<R | null> {
    if (this.busy()) return null;
    const userId = this.selectViewer();
    if (!userId) return null;
    this.busy.set(true);
    this.actionError.set('');
    try {
      const dto = await firstValueFrom(request);
      return this.session.user()?.id === userId ? update(dto) : null;
    } catch (error) {
      this.actionError.set(message(error, 'The change could not be saved.'));
      return null;
    } finally {
      this.busy.set(false);
    }
  }

  private saveAccess(created: StaffCreatedDto): StaffAccess {
    return {
      staff: this.saveStaff(created.staff),
      temporaryPassword: created.temporaryPassword,
      invitationSent: created.invitationSent
    };
  }

  private saveStaff(dto: StaffDto): StaffMember {
    const member = mapStaff(dto);
    member.branch = this.branches().find((branch) => branch.id === member.branchId)?.name ?? member.branch;
    this.staffState.update((items) => [member, ...items.filter((item) => item.id !== member.id)]);
    return member;
  }

  private saveShift(dto: ShiftDto): CashShift {
    const shift = mapShift(dto);
    this.shiftsState.update((items) => [shift, ...items.filter((item) => item.id !== shift.id)]);
    return shift;
  }
}

function staffRole(name: string): StaffRole {
  const role = STAFF_ROLES.find((item) => item === name);
  if (!role) throw new Error('Unrecognized staff role.');
  return role;
}

function mapStaff(dto: StaffDto): StaffMember {
  const { roleName, branchName, status, licenseExpiresAt, licenseVerifiedAt, ...staff } = dto;
  const statuses: StaffStatus[] = ['Active', 'Suspended', 'Invited'];
  const normalizedStatus = statuses.find((value) => value.toLowerCase() === status.toLowerCase());
  if (!normalizedStatus) throw new Error('Unrecognized staff status.');
  return {
    ...staff,
    role: staffRole(roleName),
    branch: branchName ?? '',
    status: normalizedStatus,
    licenseExpiresAt: licenseExpiresAt ?? '',
    licenseVerifiedAt: licenseVerifiedAt ?? ''
  };
}

function mapRole(dto: RoleDto): RoleDefinition {
  return { ...dto, role: staffRole(dto.name), permissions: dto.permissions.filter(isPermission) };
}

function mapShift(dto: ShiftDto): CashShift {
  const { status, branchName, ...shift } = dto;
  const shiftStatus = status === 'Open'
    ? 'Open'
    : Math.abs(dto.variance ?? 0) > DRAWER_TOLERANCE ? 'Variance' : 'Balanced';
  return { ...shift, status: shiftStatus, branch: branchName };
}

function message(error: unknown, fallback: string): string {
  return error instanceof ApiProblem ? error.errors[0]?.message ?? error.message : fallback;
}
