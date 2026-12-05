import { TestBed } from '@angular/core/testing';
import { ApiSessionStore } from '../api/api-session';
import type { AuthSession } from '../api/auth.models';
import { PERMISSION_LABELS, type Permission, type StaffRole } from '../staff';

const PERMISSIONS: Record<StaffRole, string[]> = {
  'Super Admin': Object.keys(PERMISSION_LABELS),
  'Chief Pharmacist': [
    'reports.financial', 'audit.export', 'prescriptions.verify', 'controlled.oversee',
    'drugs.add', 'adjustments.approve', 'grn.receive', 'orders.raise', 'stock.audit', 'refunds.record'
  ] satisfies Permission[],
  'Dispensing Pharmacist / Cashier': [
    'prescriptions.verify', 'pos.sales', 'drawer.manage', 'refunds.record'
  ] satisfies Permission[],
  'Store Manager': ['grn.receive', 'orders.raise', 'stock.audit'] satisfies Permission[]
};

interface TestProfile {
  id: string;
  name: string;
  email: string;
  roleCode: string;
  initials: string;
}

const PROFILES: Record<StaffRole, TestProfile> = {
  'Super Admin': {
    id: 'usr-super',
    name: 'Yitayew A.',
    email: 'yitayew@ffs.et',
    roleCode: 'SuperAdmin',
    initials: 'YA'
  },
  'Chief Pharmacist': {
    id: 'usr-chief',
    name: 'Selamawit T.',
    email: 'selamawit@ffs.et',
    roleCode: 'ChiefPharmacist',
    initials: 'ST'
  },
  'Dispensing Pharmacist / Cashier': {
    id: 'usr-dispensing',
    name: 'Dawit M.',
    email: 'dawit@ffs.et',
    roleCode: 'DispensingPharmacist',
    initials: 'DM'
  },
  'Store Manager': {
    id: 'usr-store',
    name: 'Tewodros B.',
    email: 'tewodros@ffs.et',
    roleCode: 'StoreManager',
    initials: 'TB'
  }
};

/** Seeds a signed-in API session without touching the network. */
export function signInAs(role: StaffRole = 'Super Admin'): AuthSession {
  const profile = PROFILES[role];
  const session: AuthSession = {
    accessToken: `test-access-${profile.id}`,
    refreshToken: `test-refresh-${profile.id}`,
    accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    user: {
      id: profile.id,
      code: 'EMP-001',
      name: profile.name,
      email: profile.email,
      phone: '+251 900 000 000',
      roleCode: profile.roleCode,
      roleName: role,
      branchId: 'branch-bole',
      branchName: 'Bole',
      status: 'Active',
      initials: profile.initials,
      twoFactorEnabled: false,
      lastActiveAt: null,
      startedAt: '2026-01-01',
      permissions: PERMISSIONS[role]
    }
  };

  TestBed.inject(ApiSessionStore).save(session, false);
  return session;
}
