import { Injectable, computed, inject, signal } from '@angular/core';
import type { BadgeVariant } from '../shared/components/badge/badge';
import { daysUntil, isoDaysFromNow } from './inventory';
import { AuditStore } from './audit';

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
    permissions: ['pos.sales', 'drawer.manage', 'refunds.record']
  }
];

export const BRANCHES = ['Bole', 'Kazanchis'];

export interface StaffMember {
  id: string;
  code: string;
  name: string;
  role: StaffRole;
  branch: string;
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
}

export interface CashShift {
  id: string;
  number: string;
  staffId: string;
  branch: string;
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

export interface StaffDraft {
  name: string;
  role: StaffRole;
  branch: string;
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

function at(daysAgo: number, hour: number, minute: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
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

const ALL_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((group) => group.permissions);

const ROLES: RoleDefinition[] = [
  {
    role: 'Super Admin',
    rank: 1,
    scope: 'All branches · full control',
    description: 'Owns system configuration, staff access and financial reporting.',
    permissions: ALL_PERMISSIONS
  },
  {
    role: 'Chief Pharmacist',
    rank: 2,
    scope: 'All branches · clinical authority',
    description:
      'Approves stock adjustments, oversees controlled drugs and adds new drug items.',
    permissions: [
      'reports.financial',
      'audit.export',
      'prescriptions.verify',
      'controlled.oversee',
      'drugs.add',
      'adjustments.approve',
      'grn.receive',
      'orders.raise',
      'stock.audit',
      'refunds.record'
    ]
  },
  {
    role: 'Dispensing Pharmacist / Cashier',
    rank: 3,
    scope: 'Assigned branch · counter desk',
    description:
      'Dispenses prescriptions at the counter, runs POS sales and balances the cash drawer.',
    permissions: ['prescriptions.verify', 'pos.sales', 'drawer.manage', 'refunds.record']
  },
  {
    role: 'Store Manager',
    rank: 4,
    scope: 'Assigned branch · store room',
    description: 'Receives GRN deliveries, raises supplier orders and runs stock audits.',
    permissions: ['grn.receive', 'orders.raise', 'stock.audit']
  }
];

const STAFF: StaffMember[] = [
  {
    id: 'stf-01',
    code: 'STF-001',
    name: 'Yitayew A.',
    role: 'Super Admin',
    branch: 'Bole',
    phone: '+251 91 100 0100',
    email: 'yitayew@ffs.et',
    status: 'Active',
    licenseNumber: '',
    licenseExpiresAt: '',
    licenseVerifiedAt: '',
    pinSetAt: at(46, 9, 12),
    lastActiveAt: at(0, 9, 4),
    startedAt: isoDaysFromNow(-1350),
    note: 'System owner — holds the only super admin seat.'
  },
  {
    id: 'stf-02',
    code: 'STF-002',
    name: 'Selamawit Girma',
    role: 'Chief Pharmacist',
    branch: 'Bole',
    phone: '+251 91 233 4401',
    email: 'selamawit@ffs.et',
    status: 'Active',
    licenseNumber: 'PH-2019-00412',
    licenseExpiresAt: isoDaysFromNow(40),
    licenseVerifiedAt: at(120, 10, 30),
    pinSetAt: at(210, 8, 45),
    lastActiveAt: at(0, 8, 20),
    startedAt: isoDaysFromNow(-1980),
    note: 'Counter sign-off for controlled substances.'
  },
  {
    id: 'stf-03',
    code: 'STF-003',
    name: 'Kalkidan Wolde',
    role: 'Chief Pharmacist',
    branch: 'Kazanchis',
    phone: '+251 92 118 7722',
    email: 'kalkidan@ffs.et',
    status: 'Active',
    licenseNumber: 'PH-2020-00611',
    licenseExpiresAt: isoDaysFromNow(75),
    licenseVerifiedAt: at(96, 11, 5),
    pinSetAt: at(180, 9, 30),
    lastActiveAt: at(0, 10, 15),
    startedAt: isoDaysFromNow(-1580),
    note: ''
  },
  {
    id: 'stf-04',
    code: 'STF-004',
    name: 'Dawit Mekonnen',
    role: 'Dispensing Pharmacist / Cashier',
    branch: 'Bole',
    phone: '+251 91 445 9081',
    email: 'dawit@ffs.et',
    status: 'Active',
    licenseNumber: 'PH-2021-00887',
    licenseExpiresAt: isoDaysFromNow(210),
    licenseVerifiedAt: at(64, 9, 50),
    pinSetAt: at(150, 8, 10),
    lastActiveAt: at(0, 8, 10),
    startedAt: isoDaysFromNow(-1120),
    note: 'Runs the morning drawer at Bole.'
  },
  {
    id: 'stf-05',
    code: 'STF-005',
    name: 'Rahel Assefa',
    role: 'Dispensing Pharmacist / Cashier',
    branch: 'Bole',
    phone: '+251 91 667 3345',
    email: 'rahel@ffs.et',
    status: 'Active',
    licenseNumber: 'PH-2022-01102',
    licenseExpiresAt: isoDaysFromNow(95),
    licenseVerifiedAt: at(30, 10, 0),
    pinSetAt: at(120, 9, 15),
    lastActiveAt: at(0, 14, 6),
    startedAt: isoDaysFromNow(-860),
    note: ''
  },
  {
    id: 'stf-06',
    code: 'STF-006',
    name: 'Hana Bekele',
    role: 'Dispensing Pharmacist / Cashier',
    branch: 'Bole',
    phone: '+251 91 302 8811',
    email: 'hana@ffs.et',
    status: 'Suspended',
    licenseNumber: 'PH-2018-00273',
    licenseExpiresAt: isoDaysFromNow(-8),
    licenseVerifiedAt: at(220, 9, 0),
    pinSetAt: at(300, 8, 55),
    lastActiveAt: at(2, 17, 30),
    startedAt: isoDaysFromNow(-2300),
    note: 'Access blocked after the 17:30 drawer shortage was escalated.'
  },
  {
    id: 'stf-07',
    code: 'STF-007',
    name: 'Lidya Tesfaye',
    role: 'Dispensing Pharmacist / Cashier',
    branch: 'Kazanchis',
    phone: '+251 92 776 4410',
    email: 'lidya@ffs.et',
    status: 'Active',
    licenseNumber: 'PH-2021-00934',
    licenseExpiresAt: isoDaysFromNow(330),
    licenseVerifiedAt: at(48, 9, 40),
    pinSetAt: at(140, 8, 25),
    lastActiveAt: at(0, 8, 25),
    startedAt: isoDaysFromNow(-940),
    note: ''
  },
  {
    id: 'stf-08',
    code: 'STF-008',
    name: 'Nardos Girma',
    role: 'Dispensing Pharmacist / Cashier',
    branch: 'Bole',
    phone: '+251 91 588 2260',
    email: 'nardos@ffs.et',
    status: 'Active',
    licenseNumber: 'PH-2023-01268',
    licenseExpiresAt: isoDaysFromNow(140),
    licenseVerifiedAt: at(18, 11, 20),
    pinSetAt: at(90, 9, 5),
    lastActiveAt: at(0, 14, 2),
    startedAt: isoDaysFromNow(-420),
    note: ''
  },
  {
    id: 'stf-09',
    code: 'STF-009',
    name: 'Bereket Haile',
    role: 'Dispensing Pharmacist / Cashier',
    branch: 'Kazanchis',
    phone: '+251 92 640 7735',
    email: 'bereket@ffs.et',
    status: 'Invited',
    licenseNumber: '',
    licenseExpiresAt: '',
    licenseVerifiedAt: '',
    pinSetAt: null,
    lastActiveAt: null,
    startedAt: isoDaysFromNow(4),
    note: 'Offer accepted — license and PIN pending onboarding.'
  },
  {
    id: 'stf-10',
    code: 'STF-010',
    name: 'Getachew Alemu',
    role: 'Store Manager',
    branch: 'Kazanchis',
    phone: '+251 91 771 6644',
    email: 'getachew@ffs.et',
    status: 'Active',
    licenseNumber: '',
    licenseExpiresAt: '',
    licenseVerifiedAt: '',
    pinSetAt: at(160, 10, 10),
    lastActiveAt: at(1, 16, 40),
    startedAt: isoDaysFromNow(-1180),
    note: ''
  },
  {
    id: 'stf-11',
    code: 'STF-011',
    name: 'Tewodros Kebede',
    role: 'Store Manager',
    branch: 'Bole',
    phone: '+251 91 913 5577',
    email: 'tewodros@ffs.et',
    status: 'Active',
    licenseNumber: '',
    licenseExpiresAt: '',
    licenseVerifiedAt: '',
    pinSetAt: at(130, 8, 40),
    lastActiveAt: at(0, 13, 25),
    startedAt: isoDaysFromNow(-760),
    note: ''
  }
];

const SHIFTS: CashShift[] = [
  {
    id: 'shf-08',
    number: 'SHF-2026-0149',
    staffId: 'stf-04',
    branch: 'Bole',
    openedAt: at(0, 8, 10),
    closedAt: null,
    openingFloat: 500,
    cashSales: 3240,
    cardSales: 4120,
    mobileSales: 1865,
    payouts: 120,
    countedCash: null,
    note: ''
  },
  {
    id: 'shf-07',
    number: 'SHF-2026-0148',
    staffId: 'stf-07',
    branch: 'Kazanchis',
    openedAt: at(0, 8, 25),
    closedAt: null,
    openingFloat: 400,
    cashSales: 2180,
    cardSales: 3050,
    mobileSales: 940,
    payouts: 0,
    countedCash: null,
    note: ''
  },
  {
    id: 'shf-06',
    number: 'SHF-2026-0147',
    staffId: 'stf-05',
    branch: 'Bole',
    openedAt: at(0, 7, 55),
    closedAt: at(0, 14, 5),
    openingFloat: 500,
    cashSales: 4610,
    cardSales: 5240,
    mobileSales: 2310,
    payouts: 250,
    countedCash: 4860,
    note: ''
  },
  {
    id: 'shf-05',
    number: 'SHF-2026-0146',
    staffId: 'stf-08',
    branch: 'Bole',
    openedAt: at(0, 7, 58),
    closedAt: at(0, 14, 2),
    openingFloat: 500,
    cashSales: 3980,
    cardSales: 4870,
    mobileSales: 1720,
    payouts: 100,
    countedCash: 4335,
    note: 'Short by Br 45 — receipt stubs attached to drawer sheet.'
  },
  {
    id: 'shf-04',
    number: 'SHF-2026-0145',
    staffId: 'stf-04',
    branch: 'Bole',
    openedAt: at(1, 8, 0),
    closedAt: at(1, 14, 10),
    openingFloat: 500,
    cashSales: 5120,
    cardSales: 4660,
    mobileSales: 1940,
    payouts: 300,
    countedCash: 5400,
    note: 'Over by Br 80 — unrecorded payout found at closing.'
  },
  {
    id: 'shf-03',
    number: 'SHF-2026-0144',
    staffId: 'stf-07',
    branch: 'Kazanchis',
    openedAt: at(1, 8, 12),
    closedAt: at(1, 14, 8),
    openingFloat: 400,
    cashSales: 3300,
    cardSales: 2880,
    mobileSales: 1100,
    payouts: 0,
    countedCash: 3700,
    note: ''
  },
  {
    id: 'shf-02',
    number: 'SHF-2026-0143',
    staffId: 'stf-06',
    branch: 'Bole',
    openedAt: at(2, 8, 5),
    closedAt: at(2, 17, 30),
    openingFloat: 500,
    cashSales: 6240,
    cardSales: 5110,
    mobileSales: 2280,
    payouts: 200,
    countedCash: 6380,
    note: 'Short by Br 160 — escalated to the chief pharmacist.'
  },
  {
    id: 'shf-01',
    number: 'SHF-2026-0142',
    staffId: 'stf-05',
    branch: 'Bole',
    openedAt: at(3, 8, 2),
    closedAt: at(3, 14, 0),
    openingFloat: 500,
    cashSales: 3870,
    cardSales: 4310,
    mobileSales: 1560,
    payouts: 90,
    countedCash: 4280,
    note: ''
  }
];

function sum(list: number[]): number {
  return list.reduce((total, value) => total + value, 0);
}

function pad(value: number, width: number): string {
  return `${value}`.padStart(width, '0');
}

@Injectable({ providedIn: 'root' })
export class StaffStore {
  readonly staff = signal<StaffMember[]>(STAFF);
  readonly roles = signal<RoleDefinition[]>(ROLES);
  readonly shifts = signal<CashShift[]>(SHIFTS);

  private readonly audit = inject(AuditStore);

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
    return shift.openingFloat + shift.cashSales - shift.payouts;
  }

  shiftVariance(shift: CashShift): number {
    return (shift.countedCash ?? 0) - this.shiftExpected(shift);
  }

  shiftStatus(shift: CashShift): ShiftStatus {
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

  togglePermission(role: StaffRole, permission: Permission): boolean | undefined {
    const definition = this.roleByName(role);
    if (!definition || role === 'Super Admin') return undefined;
    const granted = !definition.permissions.includes(permission);
    const permissions = granted
      ? [...definition.permissions, permission]
      : definition.permissions.filter((item) => item !== permission);
    this.roles.update((list) =>
      list.map((item) => (item.role === role ? { ...item, permissions } : item))
    );
    this.audit.log({
      action: granted ? 'Role permission granted' : 'Role permission revoked',
      entity: role,
      detail: `${granted ? 'Granted' : 'Revoked'} '${permission}' ${
        granted ? 'to' : 'from'
      } the ${role} role.`,
      category: 'staff',
      severity: 'warning',
      reference: 'Role matrix'
    });
    return granted;
  }

  addStaff(draft: StaffDraft): StaffMember | undefined {
    const name = draft.name.trim();
    const phone = draft.phone.trim();
    if (!name || !phone) return undefined;

    const member: StaffMember = {
      id: `stf-${pad(this.staff().length + 1, 2)}`,
      code: `STF-${pad(this.staff().length + 1, 3)}`,
      name,
      role: draft.role,
      branch: draft.branch,
      phone,
      email: draft.email.trim(),
      status: 'Active',
      licenseNumber: draft.licenseNumber.trim(),
      licenseExpiresAt: draft.licenseNumber.trim() ? draft.licenseExpiresAt : '',
      licenseVerifiedAt: draft.licenseNumber.trim() ? new Date().toISOString() : '',
      pinSetAt: null,
      lastActiveAt: null,
      startedAt: isoDaysFromNow(0),
      note: draft.note.trim()
    };
    this.staff.update((list) => [...list, member]);
    return member;
  }

  updateRole(staffId: string, role: StaffRole): void {
    this.staff.update((list) =>
      list.map((member) => (member.id === staffId ? { ...member, role } : member))
    );
  }

  setStatus(staffId: string, status: StaffStatus): void {
    this.staff.update((list) =>
      list.map((member) => (member.id === staffId ? { ...member, status } : member))
    );
  }

  renewLicense(staffId: string): StaffMember | undefined {
    const member = this.staff().find((item) => item.id === staffId);
    if (!member || !member.licenseNumber) return undefined;
    const remaining = daysUntil(member.licenseExpiresAt);
    const next = remaining > 0 ? isoDaysFromNow(remaining + 365) : isoDaysFromNow(365);
    const updated: StaffMember = {
      ...member,
      licenseExpiresAt: next,
      licenseVerifiedAt: new Date().toISOString()
    };
    this.staff.update((list) =>
      list.map((item) => (item.id === staffId ? updated : item))
    );
    return updated;
  }

  reconcileShift(
    shiftId: string,
    countedCash: number,
    note: string
  ): CashShift | undefined {
    const shift = this.shifts().find((item) => item.id === shiftId);
    if (!shift || shift.closedAt) return undefined;
    const counted = Math.round(countedCash);
    if (!Number.isFinite(counted) || counted < 0) return undefined;
    const closed: CashShift = {
      ...shift,
      countedCash: counted,
      closedAt: new Date().toISOString(),
      note: note.trim() || shift.note
    };
    this.shifts.update((list) =>
      list.map((item) => (item.id === shiftId ? closed : item))
    );
    return closed;
  }
}
