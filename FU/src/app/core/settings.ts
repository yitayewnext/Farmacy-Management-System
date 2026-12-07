import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import { Observable, catchError, defer, finalize, forkJoin, map, of, tap } from 'rxjs';
import { ApiClient } from './api/api-client';
import { ApiProblem } from './api/api-problem';
import { ApiSessionStore } from './api/api-session';
import type {
  NotificationPreferencesDto,
  OrganizationSettingsDto,
  UpdateFinanceRequest,
  UpdateMyProfileRequest,
  UpdatePharmacyRequest,
  UpdatePreferencesRequest,
  UserProfileDto
} from './api/generated.models';

export interface UserProfile {
  name: string;
  firstName: string;
  role: string;
  email: string;
  phone: string;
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

export type LicenseStatus = 'valid' | 'expiring' | 'expired' | 'missing';

interface OrgSettings {
  pharmacy: PharmacyProfile;
  finance: FinanceSettings;
  lastBackupAt: string | null;
}

export const LICENSE_WARNING_DAYS = 60;

const DEFAULT_NOTIFICATIONS: NotificationPrefs = {
  lowStock: true,
  expiry: true,
  transfers: true,
  claims: true,
  requisitions: false,
  dailySummary: true,
  weeklyReport: false,
};

const DEFAULT_SECURITY: SecurityPrefs = {
  sessionTimeout: 30,
  lastPasswordChange: '',
};

const DEFAULT_ORG: OrgSettings = {
  pharmacy: {
    legalName: '', tradingName: '', tin: '', licenseNumber: '',
    licenseExpiresAt: '', phone: '', email: '', address: ''
  },
  finance: {
    vatRate: 15, currency: 'Br', rounding: 'none', invoicePrefix: 'INV-',
    invoiceNext: 1, receiptPrefix: 'RCT-', receiptNext: 1, receiptFooter: ''
  },
  lastBackupAt: null
};

@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly injector = inject(Injector);
  private readonly session = inject(ApiSessionStore);
  private readonly orgState = signal<{ userId: string | undefined; settings: OrgSettings } | null>(null);
  private readonly prefsState = signal<{ userId: string | undefined; prefs: NotificationPreferencesDto } | null>(null);
  private readonly org = computed(() => {
    const current = this.orgState();
    return current && current.userId === this.session.user()?.id ? current.settings : DEFAULT_ORG;
  });
  private readonly prefs = computed(() => {
    const current = this.prefsState();
    return current && current.userId === this.session.user()?.id ? current.prefs : null;
  });
  private readonly draftCounters = signal({ invoices: 0, receipts: 0 });
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly hasOrganization = computed(() => this.org() !== DEFAULT_ORG);
  readonly hasPreferences = computed(() => this.prefs() !== null);

  readonly profile = computed<UserProfile>(() => {
    const user = this.session.user();
    return {
      name: user?.name ?? '',
      firstName: user?.name.split(/\s+/)[0] ?? '',
      role: user?.roleName ?? '',
      email: user?.email ?? '',
      phone: user?.phone ?? '',
      joinedOn: user?.startedAt ?? '',
      lastSignIn: user?.lastActiveAt ?? '',
      location: user?.branchName ?? ''
    };
  });
  readonly notifications = computed<NotificationPrefs>(() => {
    const prefs = this.prefs();
    if (!prefs) return DEFAULT_NOTIFICATIONS;
    const { lowStock, expiry, transfers, claims, requisitions, dailySummary, weeklyReport } = prefs;
    return { lowStock, expiry, transfers, claims, requisitions, dailySummary, weeklyReport };
  });
  readonly security = computed<SecurityPrefs>(() => {
    const prefs = this.prefs();
    return prefs
      ? { sessionTimeout: prefs.sessionTimeoutMinutes, lastPasswordChange: prefs.lastPasswordChangeAt ?? '' }
      : DEFAULT_SECURITY;
  });
  readonly pharmacy = computed(() => this.org().pharmacy);
  readonly finance = computed(() => this.org().finance);
  readonly lastBackupAt = computed(() => this.org().lastBackupAt);
  readonly licenseDaysLeft = computed(() => daysUntil(this.pharmacy().licenseExpiresAt));
  readonly licenseStatus = computed<LicenseStatus>(() => {
    if (!this.pharmacy().licenseExpiresAt) return 'missing';
    const days = this.licenseDaysLeft();
    if (days < 0) return 'expired';
    return days <= LICENSE_WARNING_DAYS ? 'expiring' : 'valid';
  });

  load(): Observable<void> {
    return defer(() => {
      if (this.loading()) return of(undefined);
      this.loading.set(true);
      this.loadError.set('');
      const report = (error: unknown) => {
        this.loadError.set(error instanceof ApiProblem ? error.message : 'Could not load settings.');
        return of(undefined);
      };
      return forkJoin([
        this.loadOrganization().pipe(catchError(report)),
        this.loadPreferences().pipe(catchError(report))
      ]).pipe(
        map(() => undefined),
        finalize(() => this.loading.set(false))
      );
    });
  }

  loadOrganization(): Observable<OrganizationSettingsDto> {
    return this.acceptOrganization(this.api.get<OrganizationSettingsDto>('settings'));
  }

  loadPreferences(): Observable<NotificationPreferencesDto> {
    return this.acceptPreferences(this.api.get<NotificationPreferencesDto>('settings/preferences'));
  }

  updateProfile(draft: UpdateMyProfileRequest): Observable<UserProfileDto> {
    return this.api.put<UserProfileDto>('settings/profile', draft).pipe(tap((user) => {
      const session = this.session.session();
      if (session?.user.id === user.id) this.session.update({ ...session, user });
    }));
  }

  toggleNotification(key: NotificationKey): Observable<NotificationPreferencesDto> {
    const prefs = this.notifications();
    return this.savePreferences({ ...prefs, [key]: !prefs[key] }, this.security().sessionTimeout);
  }

  updateSecurity(patch: Pick<SecurityPrefs, 'sessionTimeout'>): Observable<NotificationPreferencesDto> {
    return this.savePreferences(this.notifications(), patch.sessionTimeout);
  }

  updatePharmacy(patch: Partial<PharmacyProfile>): Observable<OrganizationSettingsDto> {
    const pharmacy = { ...this.pharmacy(), ...patch };
    const request: UpdatePharmacyRequest = {
      ...pharmacy,
      licenseExpiresAt: pharmacy.licenseExpiresAt || null
    };
    return this.acceptOrganization(this.api.put<OrganizationSettingsDto>('settings/pharmacy', request));
  }

  updateFinance(patch: Partial<FinanceSettings>): Observable<OrganizationSettingsDto> {
    const request: UpdateFinanceRequest = { ...this.finance(), ...patch };
    return this.acceptOrganization(this.api.put<OrganizationSettingsDto>('settings/finance', request));
  }

  private get api(): ApiClient {
    return this.injector.get(ApiClient);
  }

  private savePreferences(prefs: NotificationPrefs, sessionTimeoutMinutes: number) {
    const request: UpdatePreferencesRequest = { ...prefs, sessionTimeoutMinutes };
    return this.acceptPreferences(
      this.api.put<NotificationPreferencesDto>('settings/preferences', request)
    );
  }

  private acceptPreferences(source: Observable<NotificationPreferencesDto>) {
    const userId = this.session.user()?.id;
    return source.pipe(tap((prefs) => {
      if (this.session.user()?.id === userId) this.prefsState.set({ userId, prefs });
    }));
  }

  private acceptOrganization(source: Observable<OrganizationSettingsDto>) {
    const userId = this.session.user()?.id;
    return source.pipe(tap((org) => {
      if (this.session.user()?.id !== userId) return;
      this.orgState.set({
        userId,
        settings: {
          pharmacy: { ...org.pharmacy, licenseExpiresAt: org.pharmacy.licenseExpiresAt ?? '' },
          finance: { ...org.finance, rounding: roundingMode(org.finance.rounding) },
          lastBackupAt: org.lastBackupAt
        }
      });
      this.draftCounters.set({ invoices: 0, receipts: 0 });
    }));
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
    if (!Number.isFinite(next)) return '—';
    const resolved = prefix.replaceAll('{year}', String(new Date().getUTCFullYear()));
    const base = /[-/]$/.test(resolved) ? resolved : `${resolved}-`;
    return `${base}${String(Math.max(Math.round(next), 1)).padStart(4, '0')}`;
  }

  nextInvoiceNumber(): string {
    const finance = this.finance();
    return this.documentNumber(finance.invoicePrefix, finance.invoiceNext + this.draftCounters().invoices);
  }

  nextReceiptNumber(): string {
    const finance = this.finance();
    return this.documentNumber(finance.receiptPrefix, finance.receiptNext + this.draftCounters().receipts);
  }

  takeInvoiceNumber(): string {
    const number = this.nextInvoiceNumber();
    this.draftCounters.update((counters) => ({ ...counters, invoices: counters.invoices + 1 }));
    return number;
  }

  takeReceiptNumber(): string {
    const number = this.nextReceiptNumber();
    this.draftCounters.update((counters) => ({ ...counters, receipts: counters.receipts + 1 }));
    return number;
  }

}

function roundingMode(value: string): RoundingMode {
  switch (value) {
    case '0.05': case '0.10': case '0.50': case '1':
      return value;
    default:
      return 'none';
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
