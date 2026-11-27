import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  LucideBell,
  LucideBookOpen,
  LucideBuilding2,
  LucideCalendarDays,
  LucideChevronRight,
  LucideClock,
  LucideDatabase,
  LucideDownload,
  LucideHeadphones,
  LucideKeyRound,
  LucideLifeBuoy,
  LucideLockKeyhole,
  LucideLogOut,
  LucideMail,
  LucidePencil,
  LucidePhone,
  LucideReceipt,
  LucideShieldCheck,
  LucideSmartphone,
  LucideUserRound,
} from '@lucide/angular';
import { BadgeComponent } from '../../shared/components/badge/badge';
import { ButtonComponent } from '../../shared/components/button/button';
import { DrawerComponent } from '../../shared/components/drawer/drawer';
import { formatDate } from '../../core/inventory';
import {
  FinanceSettings,
  NotificationKey,
  PharmacyProfile,
  ProfileDraft,
  RoundingMode,
  SettingsStore,
  roundToMode,
} from '../../core/settings';
import { BackupService } from '../../core/backup';
import { AuthStore, TwoFactorSetup, formatSecret } from '../../core/auth';
import { AuditStore } from '../../core/audit';

type DrawerKind =
  | 'profile'
  | 'notifications'
  | 'security'
  | 'support'
  | 'logout'
  | 'pharmacy'
  | 'finance'
  | 'backup';

interface PasswordDraft {
  current: string;
  next: string;
  confirm: string;
}

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideBell,
    LucideBookOpen,
    LucideBuilding2,
    LucideCalendarDays,
    LucideChevronRight,
    LucideClock,
    LucideDatabase,
    LucideDownload,
    LucideHeadphones,
    LucideKeyRound,
    LucideLifeBuoy,
    LucideLockKeyhole,
    LucideLogOut,
    LucideMail,
    LucidePencil,
    LucidePhone,
    LucideReceipt,
    LucideShieldCheck,
    LucideSmartphone,
    LucideUserRound,
  ],
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
})
export class SettingsComponent {
  private readonly router = inject(Router);
  readonly auth = inject(AuthStore);
  private readonly audit = inject(AuditStore);
  private readonly backup = inject(BackupService);
  readonly store = inject(SettingsStore);
  readonly formatDate = formatDate;
  readonly formatSecret = formatSecret;

  readonly drawer = signal<DrawerKind | null>(null);
  readonly notice = signal('');

  readonly profileDraft = signal<ProfileDraft>({ name: '', email: '', phone: '' });
  readonly profileSubmitted = signal(false);
  readonly passwordDraft = signal<PasswordDraft>({ current: '', next: '', confirm: '' });
  readonly passwordSubmitted = signal(false);
  readonly passwordError = signal('');
  readonly pharmacyDraft = signal<PharmacyProfile>(this.store.pharmacy());
  readonly pharmacySubmitted = signal(false);
  readonly financeDraft = signal<FinanceSettings>(this.store.finance());
  readonly financeSubmitted = signal(false);

  readonly twoFactorStage = signal<'idle' | 'setup' | 'recovery' | 'disable'>('idle');
  readonly twoFactorSetup = signal<TwoFactorSetup | null>(null);
  readonly twoFactorCodes = signal<string[]>([]);
  readonly twoFactorError = signal('');
  readonly twoFactorBusy = signal(false);
  twoFactorCode = '';
  twoFactorPassword = '';

  readonly sessionTimeouts = [
    { value: 15, label: 'After 15 minutes' },
    { value: 30, label: 'After 30 minutes' },
    { value: 60, label: 'After 1 hour' },
    { value: 120, label: 'After 2 hours' },
  ];

  readonly roundingOptions: { value: RoundingMode; label: string }[] = [
    { value: 'none', label: 'Exact amount (2 decimals)' },
    { value: '0.05', label: 'Nearest 5 cents' },
    { value: '0.10', label: 'Nearest 10 cents' },
    { value: '0.50', label: 'Nearest 50 cents' },
    { value: '1', label: 'Nearest whole Birr' },
  ];

  readonly invoicePreview = computed(() =>
    this.store.documentNumber(this.financeDraft().invoicePrefix, this.financeDraft().invoiceNext),
  );
  readonly receiptPreview = computed(() =>
    this.store.documentNumber(this.financeDraft().receiptPrefix, this.financeDraft().receiptNext),
  );
  readonly sampleTotal = 1000;
  readonly vatPreview = computed(
    () => Math.round(this.sampleTotal * this.financeDraft().vatRate) / 100,
  );
  readonly roundedPreview = computed(() =>
    roundToMode(this.sampleTotal + this.vatPreview(), this.financeDraft().rounding),
  );
  readonly backupSummary = computed(() => this.backup.summary());
  readonly backupTotal = computed(() => this.backup.totalRecords());
  readonly licenseLabel = computed(() => {
    const days = this.store.licenseDaysLeft();
    const status = this.store.licenseStatus();
    if (status === 'expired') {
      return `Licence expired ${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} ago`;
    }
    if (status === 'expiring') {
      return `Licence expires in ${days} ${days === 1 ? 'day' : 'days'}`;
    }
    return 'Licence valid';
  });
  readonly lastBackupLabel = computed(() => {
    const at = this.store.lastBackupAt();
    return at ? `Backed up ${formatDate(at)}` : 'Never backed up';
  });

  readonly notificationRows: {
    key: NotificationKey;
    title: string;
    description: string;
  }[] = [
    {
      key: 'lowStock',
      title: 'Low stock warnings',
      description: 'When a medicine falls below its reorder level.',
    },
    {
      key: 'expiry',
      title: 'Expiry alerts',
      description: '30, 60 and 90-day batch expiry reminders.',
    },
    {
      key: 'transfers',
      title: 'Transfer updates',
      description: 'Requests, dispatch and receipt confirmations.',
    },
    {
      key: 'claims',
      title: 'Insurance claim updates',
      description: 'Claims waiting on review, approval or settlement.',
    },
    {
      key: 'requisitions',
      title: 'Requisition approvals',
      description: 'When a branch request needs review.',
    },
    {
      key: 'dailySummary',
      title: 'Daily summary',
      description: 'End-of-day stock and dispensing digest.',
    },
    {
      key: 'weeklyReport',
      title: 'Weekly report',
      description: 'Monday stock movement and margin recap.',
    },
  ];

  readonly profileErrors = computed(() => {
    const draft = this.profileDraft();
    const email = draft.email.trim();
    return {
      name: draft.name.trim() ? '' : 'Enter a full name.',
      email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? '' : 'Enter a valid email address.',
    };
  });

  readonly passwordErrors = computed(() => {
    const draft = this.passwordDraft();
    return {
      current: draft.current ? '' : 'Enter your current password.',
      next:
        draft.next.length < 8
          ? 'Use at least 8 characters.'
          : draft.next === draft.current
            ? 'Choose a password you have not used here.'
            : '',
      confirm: draft.confirm === draft.next ? '' : 'Passwords do not match.',
    };
  });

  readonly pharmacyErrors = computed(() => {
    const draft = this.pharmacyDraft();
    const email = draft.email.trim();
    return {
      tradingName: draft.tradingName.trim() ? '' : 'Enter the trading name.',
      legalName: draft.legalName.trim() ? '' : 'Enter the registered legal name.',
      tin: /^\d{10}$/.test(draft.tin.trim()) ? '' : 'TIN must be 10 digits.',
      licenseNumber: draft.licenseNumber.trim() ? '' : 'Enter the licence number.',
      licenseExpiresAt: draft.licenseExpiresAt ? '' : 'Choose the licence expiry date.',
      email:
        !email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? '' : 'Enter a valid email address.',
    };
  });

  readonly financeErrors = computed(() => {
    const draft = this.financeDraft();
    const vat = Number(draft.vatRate);
    const invoiceNext = Number(draft.invoiceNext);
    const receiptNext = Number(draft.receiptNext);
    return {
      vatRate:
        Number.isFinite(vat) && vat >= 0 && vat <= 100 ? '' : 'Use a rate between 0 and 100.',
      currency: draft.currency.trim() ? '' : 'Enter a currency label.',
      invoicePrefix: draft.invoicePrefix.trim() ? '' : 'Enter an invoice prefix.',
      invoiceNext: Number.isFinite(invoiceNext) && invoiceNext >= 1 ? '' : 'Start at 1 or higher.',
      receiptPrefix: draft.receiptPrefix.trim() ? '' : 'Enter a receipt prefix.',
      receiptNext: Number.isFinite(receiptNext) && receiptNext >= 1 ? '' : 'Start at 1 or higher.',
    };
  });

  patchProfile(patch: Partial<ProfileDraft>): void {
    this.profileDraft.update((draft) => ({ ...draft, ...patch }));
  }

  patchPassword(patch: Partial<PasswordDraft>): void {
    this.passwordError.set('');
    this.passwordDraft.update((draft) => ({ ...draft, ...patch }));
  }

  patchPharmacy(patch: Partial<PharmacyProfile>): void {
    this.pharmacyDraft.update((draft) => ({ ...draft, ...patch }));
  }

  patchFinance(patch: Partial<FinanceSettings>): void {
    this.financeDraft.update((draft) => ({ ...draft, ...patch }));
  }

  setFinanceNumber(key: 'vatRate' | 'invoiceNext' | 'receiptNext', value: unknown): void {
    const parsed = Number(value);
    const next = Number.isFinite(parsed) ? parsed : 0;
    this.financeDraft.update((draft) => {
      if (key === 'vatRate') return { ...draft, vatRate: next };
      if (key === 'invoiceNext') return { ...draft, invoiceNext: next };
      return { ...draft, receiptNext: next };
    });
  }

  previewAmount(value: number): string {
    return `${this.financeDraft().currency.trim() || 'Br'} ${value.toFixed(2)}`;
  }

  openProfile(): void {
    const profile = this.store.profile();
    this.profileDraft.set({
      name: profile.name,
      email: profile.email,
      phone: profile.phone,
    });
    this.profileSubmitted.set(false);
    this.drawer.set('profile');
  }

  openNotifications(): void {
    this.drawer.set('notifications');
  }

  openSecurity(): void {
    this.passwordDraft.set({ current: '', next: '', confirm: '' });
    this.passwordSubmitted.set(false);
    this.passwordError.set('');
    this.resetTwoFactor();
    this.drawer.set('security');
  }

  openSupport(): void {
    this.drawer.set('support');
  }

  openLogout(): void {
    this.drawer.set('logout');
  }

  openPharmacy(): void {
    this.pharmacyDraft.set({ ...this.store.pharmacy() });
    this.pharmacySubmitted.set(false);
    this.drawer.set('pharmacy');
  }

  openFinance(): void {
    this.financeDraft.set({ ...this.store.finance() });
    this.financeSubmitted.set(false);
    this.drawer.set('finance');
  }

  openBackup(): void {
    this.drawer.set('backup');
  }

  closeDrawer(): void {
    this.drawer.set(null);
  }

  saveProfile(): void {
    this.profileSubmitted.set(true);
    if (this.profileErrors().name || this.profileErrors().email) return;
    const draft = this.profileDraft();
    const name = draft.name.trim();
    this.store.updateProfile({
      name,
      firstName: name.split(/\s+/)[0],
      email: draft.email.trim(),
      phone: draft.phone.trim(),
    });
    this.drawer.set(null);
    this.notice.set(`Profile updated for ${name}.`);
  }

  toggleNotification(key: NotificationKey): void {
    this.store.toggleNotification(key);
  }

  async beginTwoFactorChange(): Promise<void> {
    this.twoFactorError.set('');
    this.twoFactorCode = '';
    this.twoFactorPassword = '';

    if (this.auth.twoFactorEnabled()) {
      this.twoFactorStage.set('disable');
      return;
    }

    this.twoFactorBusy.set(true);
    try {
      const setup = await firstValueFrom(this.auth.startTwoFactorSetup());
      this.twoFactorSetup.set(setup);
      this.twoFactorStage.set('setup');
    } catch {
      this.twoFactorError.set('We could not start two-step setup. Try again.');
    } finally {
      this.twoFactorBusy.set(false);
    }
  }

  async confirmTwoFactor(): Promise<void> {
    if (this.twoFactorBusy()) return;
    this.twoFactorError.set('');
    if (!/^\d{6}$/.test(this.twoFactorCode.trim())) {
      this.twoFactorError.set('Enter the 6-digit code from the authenticator app.');
      return;
    }

    this.twoFactorBusy.set(true);
    const result = await firstValueFrom(this.auth.enableTwoFactor(this.twoFactorCode.trim()));
    this.twoFactorBusy.set(false);

    if (!result.ok) {
      this.twoFactorError.set(result.message);
      this.twoFactorCode = '';
      return;
    }

    this.twoFactorCodes.set(result.recoveryCodes);
    this.twoFactorStage.set('recovery');
  }

  finishTwoFactor(): void {
    this.resetTwoFactor();
    this.notice.set('Two-step verification is on. Store the recovery codes somewhere safe.');
  }

  async disableTwoFactor(): Promise<void> {
    this.twoFactorError.set('');
    if (!this.twoFactorPassword || !/^\d{6}$/.test(this.twoFactorCode.trim())) {
      this.twoFactorError.set('Enter your password and the current 6-digit code.');
      return;
    }

    this.twoFactorBusy.set(true);
    const result = await firstValueFrom(
      this.auth.disableTwoFactor(this.twoFactorPassword, this.twoFactorCode.trim())
    );
    this.twoFactorBusy.set(false);

    if (!result.ok) {
      this.twoFactorError.set(result.message);
      return;
    }
    this.resetTwoFactor();
    this.notice.set('Two-step verification is off. Sign-in asks for the password only.');
  }

  cancelTwoFactorChange(): void {
    this.resetTwoFactor();
  }

  private resetTwoFactor(): void {
    this.twoFactorStage.set('idle');
    this.twoFactorSetup.set(null);
    this.twoFactorCodes.set([]);
    this.twoFactorError.set('');
    this.twoFactorCode = '';
    this.twoFactorPassword = '';
  }

  setSessionTimeout(value: string): void {
    this.store.updateSecurity({ sessionTimeout: Number(value) });
  }

  async updatePassword(): Promise<void> {
    this.passwordSubmitted.set(true);
    this.passwordError.set('');
    const errors = this.passwordErrors();
    if (errors.current || errors.next || errors.confirm) return;
    const draft = this.passwordDraft();
    const result = await firstValueFrom(this.auth.changePassword(draft.current, draft.next));
    if (!result.ok) {
      this.passwordError.set(result.message);
      return;
    }
    this.passwordDraft.set({ current: '', next: '', confirm: '' });
    this.passwordSubmitted.set(false);
    this.drawer.set(null);
    this.notice.set('Password updated. Use it the next time you sign in.');
  }

  finishNotifications(): void {
    this.drawer.set(null);
    this.notice.set('Notification preferences saved.');
  }

  savePharmacy(): void {
    this.pharmacySubmitted.set(true);
    if (Object.values(this.pharmacyErrors()).some(Boolean)) return;
    const draft = this.pharmacyDraft();
    this.store.updatePharmacy({
      ...draft,
      tradingName: draft.tradingName.trim(),
      legalName: draft.legalName.trim(),
      tin: draft.tin.trim(),
      licenseNumber: draft.licenseNumber.trim(),
      email: draft.email.trim(),
      phone: draft.phone.trim(),
      address: draft.address.trim(),
    });
    this.drawer.set(null);
    this.audit.log({
      action: 'Pharmacy profile updated',
      entity: draft.tradingName.trim(),
      detail: `Licence ${draft.licenseNumber.trim()} recorded with expiry ${formatDate(
        draft.licenseExpiresAt
      )}, TIN ${draft.tin.trim()}.`,
      category: 'settings',
      reference: 'ap-org-settings'
    });
    this.notice.set(`Pharmacy details saved for ${draft.tradingName.trim()}.`);
  }

  saveFinance(): void {
    this.financeSubmitted.set(true);
    if (Object.values(this.financeErrors()).some(Boolean)) return;
    const draft = this.financeDraft();
    this.store.updateFinance({
      ...draft,
      vatRate: Math.round(Number(draft.vatRate) * 100) / 100,
      currency: draft.currency.trim(),
      invoicePrefix: draft.invoicePrefix.trim(),
      invoiceNext: Math.max(Math.round(Number(draft.invoiceNext)), 1),
      receiptPrefix: draft.receiptPrefix.trim(),
      receiptNext: Math.max(Math.round(Number(draft.receiptNext)), 1),
      receiptFooter: draft.receiptFooter.trim(),
    });
    this.drawer.set(null);
    this.audit.log({
      action: 'Finance settings updated',
      entity: 'Workspace',
      detail: `VAT ${draft.vatRate}% and ${draft.rounding} rounding saved. Invoices continue at ${
        draft.invoicePrefix
      }${draft.invoiceNext}.`,
      category: 'settings',
      reference: 'ap-org-settings'
    });
    this.notice.set('Finance and receipt settings saved.');
  }

  downloadBackup(): void {
    const result = this.backup.download();
    this.audit.log({
      action: 'Workspace backup exported',
      entity: 'Workspace',
      detail: `${result.totalRecords} records written to ${result.filename}.`,
      category: 'settings',
      reference: result.filename
    });
    this.drawer.set(null);
    this.notice.set(`Backup saved as ${result.filename} with ${result.totalRecords} records.`);
  }

  confirmLogout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
