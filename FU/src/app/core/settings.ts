import { Injectable, computed, signal } from '@angular/core';
import { CURRENT_USER } from './user';

export interface UserProfile {
  name: string;
  firstName: string;
  role: string;
  email: string;
  phone: string;
  avatar: string;
  joinedOn: string;
  lastSignIn: string;
  location: string;
}

export interface NotificationPrefs {
  lowStock: boolean;
  expiry: boolean;
  transfers: boolean;
  claims: boolean;
  requisitions: boolean;
  dailySummary: boolean;
  weeklyReport: boolean;
}

export type NotificationKey = keyof NotificationPrefs;

export interface SecurityPrefs {
  sessionTimeout: number;
  lastPasswordChange: string;
}

export interface ProfileDraft {
  name: string;
  email: string;
  phone: string;
}

export interface PharmacyProfile {
  legalName: string;
  tradingName: string;
  tin: string;
  licenseNumber: string;
  licenseExpiresAt: string;
  phone: string;
  email: string;
  address: string;
}

export type RoundingMode = 'none' | '0.05' | '0.10' | '0.50' | '1';

export interface FinanceSettings {
  vatRate: number;
  currency: string;
  rounding: RoundingMode;
  invoicePrefix: string;
  invoiceNext: number;
  receiptPrefix: string;
  receiptNext: number;
  receiptFooter: string;
}

export type LicenseStatus = 'valid' | 'expiring' | 'expired';

interface OrgSettings {
  pharmacy: PharmacyProfile;
  finance: FinanceSettings;
  lastBackupAt: string | null;
}

export const ORG_STORAGE_KEY = 'ap-org-settings';
export const LICENSE_WARNING_DAYS = 60;

const PROFILE_SEED: UserProfile = {
  ...CURRENT_USER,
  phone: '+251 91 234 5678',
  joinedOn: '2024-02-12',
  lastSignIn: '2026-11-19',
  location: 'Central warehouse · Addis Ababa',
};

const NOTIFICATION_SEED: NotificationPrefs = {
  lowStock: true,
  expiry: true,
  transfers: true,
  claims: true,
  requisitions: false,
  dailySummary: true,
  weeklyReport: false,
};

const SECURITY_SEED: SecurityPrefs = {
  sessionTimeout: 30,
  lastPasswordChange: '2026-08-02',
};

const PHARMACY_SEED: PharmacyProfile = {
  legalName: 'FFS Distribution PLC',
  tradingName: 'FFS',
  tin: '0009876543',
  licenseNumber: 'EFDA/PH/2019/0417',
  licenseExpiresAt: '2027-03-31',
  phone: '+251 11 555 0199',
  email: 'operations@ffs.et',
  address: 'Bole Sub-city, Woreda 03, Addis Ababa',
};

const FINANCE_SEED: FinanceSettings = {
  vatRate: 15,
  currency: 'Br',
  rounding: 'none',
  invoicePrefix: 'INV-2026-',
  invoiceNext: 435,
  receiptPrefix: 'RCT-2026-',
  receiptNext: 1208,
  receiptFooter: 'Thank you for choosing FFS. Dispensed medicines cannot be returned.',
};

@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly profileState = signal<UserProfile>(PROFILE_SEED);
  private readonly notificationState = signal<NotificationPrefs>(NOTIFICATION_SEED);
  private readonly securityState = signal<SecurityPrefs>(SECURITY_SEED);
  private readonly orgState = signal<OrgSettings>(loadOrgSettings());

  readonly profile = this.profileState.asReadonly();
  readonly notifications = this.notificationState.asReadonly();
  readonly security = this.securityState.asReadonly();
  readonly pharmacy = computed(() => this.orgState().pharmacy);
  readonly finance = computed(() => this.orgState().finance);
  readonly lastBackupAt = computed(() => this.orgState().lastBackupAt);
  readonly licenseDaysLeft = computed(() => daysUntil(this.orgState().pharmacy.licenseExpiresAt));
  readonly licenseStatus = computed<LicenseStatus>(() => {
    const days = this.licenseDaysLeft();
    if (days < 0) return 'expired';
    return days <= LICENSE_WARNING_DAYS ? 'expiring' : 'valid';
  });

  readonly enabledNotifications = computed(
    () => Object.values(this.notificationState()).filter(Boolean).length,
  );
  readonly notificationTotal = computed(() => Object.keys(this.notificationState()).length);

  updateProfile(patch: Partial<UserProfile>): void {
    this.profileState.update((profile) => ({ ...profile, ...patch }));
  }

  toggleNotification(key: NotificationKey): void {
    this.notificationState.update((prefs) => ({ ...prefs, [key]: !prefs[key] }));
  }

  updateSecurity(patch: Partial<SecurityPrefs>): void {
    this.securityState.update((prefs) => ({ ...prefs, ...patch }));
  }

  updatePharmacy(patch: Partial<PharmacyProfile>): void {
    this.orgState.update((org) => ({ ...org, pharmacy: { ...org.pharmacy, ...patch } }));
    this.persistOrg();
  }

  updateFinance(patch: Partial<FinanceSettings>): void {
    this.orgState.update((org) => ({ ...org, finance: { ...org.finance, ...patch } }));
    this.persistOrg();
  }

  recordBackup(at = new Date().toISOString()): void {
    this.orgState.update((org) => ({ ...org, lastBackupAt: at }));
    this.persistOrg();
  }

  roundMoney(value: number): number {
    return roundToMode(value, this.finance().rounding);
  }

  taxOn(amount: number): number {
    return Math.round(((amount * this.finance().vatRate) / 100) * 100) / 100;
  }

  withTax(amount: number): number {
    return Math.round((amount + this.taxOn(amount)) * 100) / 100;
  }

  documentNumber(prefix: string, next: number): string {
    const base = /[-/]$/.test(prefix) ? prefix : `${prefix}-`;
    return `${base}${String(Math.max(Math.round(next), 1)).padStart(4, '0')}`;
  }

  nextInvoiceNumber(): string {
    const finance = this.finance();
    return this.documentNumber(finance.invoicePrefix, finance.invoiceNext);
  }

  nextReceiptNumber(): string {
    const finance = this.finance();
    return this.documentNumber(finance.receiptPrefix, finance.receiptNext);
  }

  takeInvoiceNumber(): string {
    const finance = this.finance();
    const number = this.documentNumber(finance.invoicePrefix, finance.invoiceNext);
    this.updateFinance({ invoiceNext: Math.max(finance.invoiceNext, 1) + 1 });
    return number;
  }

  takeReceiptNumber(): string {
    const finance = this.finance();
    const number = this.documentNumber(finance.receiptPrefix, finance.receiptNext);
    this.updateFinance({ receiptNext: Math.max(finance.receiptNext, 1) + 1 });
    return number;
  }

  private persistOrg(): void {
    try {
      localStorage.setItem(ORG_STORAGE_KEY, JSON.stringify(this.orgState()));
    } catch {
      // Storage can be unavailable (private mode); settings stay in memory.
    }
  }
}

export function roundToMode(value: number, mode: RoundingMode): number {
  let rounded: number;
  switch (mode) {
    case '0.05':
      rounded = Math.round(value / 0.05) * 0.05;
      break;
    case '0.10':
      rounded = Math.round(value / 0.1) * 0.1;
      break;
    case '0.50':
      rounded = Math.round(value / 0.5) * 0.5;
      break;
    case '1':
      rounded = Math.round(value);
      break;
    default:
      rounded = Math.round(value * 100) / 100;
  }
  return Math.round(rounded * 100) / 100;
}

function daysUntil(date: string): number {
  const target = new Date(`${date}T00:00:00`);
  if (Number.isNaN(target.getTime())) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function loadOrgSettings(): OrgSettings {
  const seed = (): OrgSettings => ({
    pharmacy: { ...PHARMACY_SEED },
    finance: { ...FINANCE_SEED },
    lastBackupAt: null,
  });

  try {
    const raw = localStorage.getItem(ORG_STORAGE_KEY);
    if (!raw) return seed();
    const parsed = JSON.parse(raw) as Partial<OrgSettings>;
    return {
      pharmacy: { ...PHARMACY_SEED, ...parsed.pharmacy },
      finance: { ...FINANCE_SEED, ...parsed.finance },
      lastBackupAt: parsed.lastBackupAt ?? null,
    };
  } catch {
    return seed();
  }
}
