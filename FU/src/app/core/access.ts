import type { Permission } from './staff';

/**
 * Section access is granted when the signed-in role holds at least one of the
 * listed permissions. Keep this map as the single source of truth for both
 * route guards and sidebar visibility.
 */
export const SECTION_PERMISSIONS = {
  home: [],
  inventory: ['drugs.add', 'adjustments.approve', 'stock.audit', 'grn.receive'],
  branches: ['branches.manage', 'stock.audit', 'adjustments.approve', 'staff.manage'],
  procurement: ['grn.receive', 'orders.raise', 'adjustments.approve'],
  dispensing: ['prescriptions.verify', 'pos.sales', 'drawer.manage', 'refunds.record'],
  billing: ['reports.financial', 'pos.sales', 'refunds.record'],
  staff: ['staff.manage'],
  analytics: ['reports.financial'],
  reports: ['reports.financial', 'controlled.oversee', 'stock.audit', 'audit.export'],
  setting: []
} satisfies Record<string, Permission[]>;

export type SectionKey = keyof typeof SECTION_PERMISSIONS;

export const REPORT_PERMISSIONS = {
  margin: ['reports.financial'],
  controlled: ['controlled.oversee', 'reports.financial'],
  audit: ['audit.export']
} satisfies Record<string, Permission[]>;
