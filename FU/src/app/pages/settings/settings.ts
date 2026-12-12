import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, distinctUntilChanged, firstValueFrom, map, pairwise, startWith } from 'rxjs';
import {
  LucideBell,
  LucideBookOpen,
  LucideBuilding2,
  LucideCalendarClock,
  LucideCalendarDays,
  LucideChevronRight,
  LucideClock,
  LucideDatabase,
  LucideDownload,
  LucideKeyRound,
  LucideLifeBuoy,
  LucideMail,
  LucidePhone,
  LucideReceipt,
  LucideShieldCheck,
  LucideSmartphone,
  LucideUserRound,
} from '@lucide/angular';
import { BadgeComponent } from '../../shared/components/badge/badge';
import { ButtonComponent } from '../../shared/components/button/button';
import { DrawerComponent } from '../../shared/components/drawer/drawer';
import { LoginHistoryComponent } from '../../shared/components/login-history/login-history';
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
import { JobsService } from '../../core/jobs';
import { AuthStore, TwoFactorSetup, formatSecret } from '../../core/auth';
import { ApiProblem } from '../../core/api/api-problem';
import { ApiClient } from '../../core/api/api-client';
import { NotificationStore } from '../../core/notifications';
import type { BackupPreviewDto, JobBoardDto, JobDto, RestoreResultDto, SupportContactDto } from '../../core/api/generated.models';

type DrawerKind =
  | 'profile'
  | 'notifications'
  | 'security'
  | 'support'
  | 'pharmacy'
  | 'finance'
  | 'backup'
  | 'jobs';

interface PasswordDraft {
  current: string;
  next: string;
  confirm: string;
}

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LoginHistoryComponent,
    LucideBell,
    LucideBookOpen,
    LucideBuilding2,
    LucideCalendarClock,
    LucideCalendarDays,
    LucideChevronRight,
    LucideClock,
    LucideDatabase,
    LucideDownload,
    LucideKeyRound,
    LucideLifeBuoy,
    LucideMail,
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
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthStore);
  private readonly backup = inject(BackupService);
  private readonly jobs = inject(JobsService);
  private readonly api = inject(ApiClient);
  private readonly inbox = inject(NotificationStore);
  readonly store = inject(SettingsStore);
  readonly formatDate = formatDate;
  readonly formatSecret = formatSecret;

  readonly drawer = signal<DrawerKind | null>(null);
  readonly notice = signal('');
  readonly busy = signal(false);
  readonly actionError = signal('');
  readonly canManage = computed(() => this.auth.has('settings.manage'));
  readonly canExport = computed(() => this.auth.role() === 'Super Admin');
  readonly canEditOrganization = computed(
    () => this.canManage() && this.store.hasOrganization() && !this.store.loading(),
  );

  readonly profileDraft = signal<ProfileDraft>({ name: '', email: '', phone: '' });
  readonly profileSubmitted = signal(false);
  readonly passwordDraft = signal<PasswordDraft>({ current: '', next: '', confirm: '' });
  readonly passwordSubmitted = signal(false);
  readonly passwordError = signal('');
  readonly pharmacyDraft = signal<PharmacyProfile>(this.store.pharmacy());
  readonly pharmacySubmitted = signal(false);
  readonly financeDraft = signal<FinanceSettings>(this.store.finance());
  readonly financeSubmitted = signal(false);
  readonly financeReady = signal(false);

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
  readonly isSelectedTimeout = (option: { value: number }): boolean =>
    option.value === this.store.security().sessionTimeout;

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
  readonly backupPreview = signal<BackupPreviewDto | null>(null);
  readonly restoreFile = signal<File | null>(null);
  readonly restoreResult = signal<RestoreResultDto | null>(null);
  readonly jobBoard = signal<JobBoardDto | null>(null);
  readonly runningJob = signal('');
  readonly support = signal<SupportContactDto | null>(null);
  readonly licenseLabel = computed(() => {
    const days = this.store.licenseDaysLeft();
    const status = this.store.licenseStatus();
    if (status === 'missing') return 'Licence expiry missing';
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
    return at ? `Backed up ${formatDate(at)}` : 'No backup recorded';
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
      description: 'Expired batches and batches due to expire within 90 days.',
    },
    {
      key: 'transfers',
      title: 'Transfer updates',
      description: 'Open requests, approvals and dispatches awaiting receipt.',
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
      description: 'Sales and dispensing activity from the previous day, also by email if your server sends it.',
    },
    {
      key: 'weeklyReport',
      title: 'Weekly report',
      description: 'Units sold and gross margin for the previous week, also by email if your server sends it.',
    },
  ];

  readonly enabledNotifications = computed(() =>
    this.notificationRows.filter(({ key }) => this.store.notifications()[key]).length,
  );

  constructor() {
    void this.reload();
    this.route.queryParamMap.pipe(
      map((params) => params.get('panel') === 'account'),
      startWith(false),
      distinctUntilChanged(),
      pairwise(),
      takeUntilDestroyed(),
    ).subscribe(([wasOpen, open]) => {
      if (open) this.openProfile();
      else if (wasOpen && this.drawer() === 'profile') this.closeDrawer();
    });
  }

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
            ? 'Choose a different password.'
            : '',
      confirm: draft.confirm === draft.next ? '' : 'Passwords do not match.',
    };
  });

  readonly pharmacyErrors = computed(() => {
    const draft = this.pharmacyDraft();
    const email = draft.email.trim();
    return {
      legalName: draft.legalName.trim() ? '' : 'Enter the registered legal name.',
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
      invoiceNext: this.counterError(invoiceNext, this.store.finance().invoiceNext),
      receiptPrefix: draft.receiptPrefix.trim() ? '' : 'Enter a receipt prefix.',
      receiptNext: this.counterError(receiptNext, this.store.finance().receiptNext),
    };
  });

  private counterError(next: number, current: number): string {
    if (!Number.isInteger(next) || next < current || next >= 2_147_483_647) {
      return `Enter a whole number from ${current} to 2147483646.`;
    }
    return '';
  }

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

  setFinanceNumber(key: 'vatRate' | 'invoiceNext' | 'receiptNext', value: number | null): void {
    this.patchFinance({ [key]: value ?? Number.NaN });
  }

  previewAmount(value: number): string {
    return Number.isFinite(value) ? `${this.financeDraft().currency.trim() || 'Br'} ${value.toFixed(2)}` : '—';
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

  async openSupport(): Promise<void> {
    this.support.set(null);
    this.drawer.set('support');
    await this.run(this.api.get<SupportContactDto>('settings/support'), (support) =>
      this.support.set(support),
    );
  }

  openPharmacy(): void {
    if (!this.canEditOrganization()) return;
    this.pharmacySubmitted.set(false);
    this.pharmacyDraft.set(this.store.pharmacy());
    this.drawer.set('pharmacy');
  }

  async openFinance(): Promise<void> {
    if (!this.canEditOrganization()) return;
    this.financeSubmitted.set(false);
    this.financeReady.set(false);
    this.drawer.set('finance');
    await this.run(this.store.loadOrganization(), () => {
      this.financeDraft.set(this.store.finance());
      this.financeReady.set(true);
    });
  }

  async openBackup(): Promise<void> {
    if (!this.canExport()) return;
    this.backupPreview.set(null);
    this.restoreFile.set(null);
    this.restoreResult.set(null);
    this.drawer.set('backup');
    await this.run(this.backup.preview(), (preview) => this.backupPreview.set(preview));
  }

  async openJobs(): Promise<void> {
    if (!this.canExport()) return;
    this.jobBoard.set(null);
    this.drawer.set('jobs');
    await this.run(this.jobs.board(), (board) => this.jobBoard.set(board));
  }

  async runJob(job: JobDto): Promise<void> {
    if (this.busy() || !job.enabled) return;
    this.runningJob.set(job.name);
    await this.run(this.jobs.run(job.name), (updated) => {
      this.jobBoard.update((board) => board && {
        ...board, jobs: board.jobs.map((item) => item.name === updated.name ? updated : item)
      });
      void this.inbox.refresh();
    });
    this.runningJob.set('');
  }

  jobTone(job: JobDto): 'success' | 'danger' | 'info' | 'neutral' {
    if (!job.enabled) return 'neutral';
    if (job.lastStatus === 'succeeded') return 'success';
    if (job.lastStatus === 'failed') return 'danger';
    return job.lastStatus === 'running' ? 'info' : 'neutral';
  }

  jobLabel(job: JobDto): string {
    if (!job.enabled) return 'Not configured';
    if (job.lastStatus === 'succeeded') return 'Succeeded';
    if (job.lastStatus === 'failed') return 'Failed';
    return job.lastStatus === 'running' ? 'Running' : 'Never run';
  }

  jobTime(iso: string): string {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  }

  closeDrawer(): void {
    if (this.busy() || this.twoFactorBusy()) return;
    if (this.restoreResult()) {
      // The restored account replaced this one, so the current session no longer exists.
      this.auth.logout();
      void this.router.navigateByUrl('/login');
      return;
    }
    this.passwordDraft.set({ current: '', next: '', confirm: '' });
    this.resetTwoFactor();
    this.dismissDrawer();
    this.actionError.set('');
  }

  async saveProfile(): Promise<void> {
    this.profileSubmitted.set(true);
    if (this.profileErrors().name || this.profileErrors().email) return;
    const draft = this.profileDraft();
    const name = draft.name.trim();
    await this.run(this.store.updateProfile({
      name,
      email: draft.email.trim(),
      phone: draft.phone.trim(),
    }), () => this.saved(`Profile updated for ${name}.`));
  }

  async toggleNotification(key: NotificationKey): Promise<void> {
    if (this.store.loading() || !this.store.hasPreferences()) return;
    await this.run(this.store.toggleNotification(key), () => void this.inbox.refresh());
  }

  async beginTwoFactorChange(): Promise<void> {
    if (this.twoFactorBusy()) return;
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

  async setSessionTimeout(event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    if (!this.store.loading() && this.store.hasPreferences()) {
      await this.run(this.store.updateSecurity({ sessionTimeout: Number(select.value) }));
    }
    select.value = String(this.store.security().sessionTimeout);
  }

  async updatePassword(): Promise<void> {
    this.passwordSubmitted.set(true);
    this.passwordError.set('');
    const errors = this.passwordErrors();
    if (errors.current || errors.next || errors.confirm) return;
    const draft = this.passwordDraft();
    await this.run(this.auth.changePassword(draft.current, draft.next), (result) => {
      if (!result.ok) {
        this.passwordError.set(result.message);
        return;
      }
      this.passwordDraft.set({ current: '', next: '', confirm: '' });
      this.passwordSubmitted.set(false);
      this.resetTwoFactor();
      this.saved('Use your updated password the next time you sign in.');
      void this.reload();
    });
  }

  finishNotifications(): void {
    this.closeDrawer();
  }

  async savePharmacy(): Promise<void> {
    if (!this.canEditOrganization()) return;
    this.pharmacySubmitted.set(true);
    if (Object.values(this.pharmacyErrors()).some(Boolean)) return;
    const draft = this.pharmacyDraft();
    await this.run(this.store.updatePharmacy({
      ...draft,
      tradingName: draft.tradingName.trim(),
      legalName: draft.legalName.trim(),
      tin: draft.tin.trim(),
      licenseNumber: draft.licenseNumber.trim(),
      email: draft.email.trim(),
      phone: draft.phone.trim(),
      address: draft.address.trim(),
    }), () => this.saved(`Pharmacy details saved for ${draft.tradingName.trim()}.`));
  }

  async saveFinance(): Promise<void> {
    if (!this.canEditOrganization() || !this.financeReady()) return;
    this.financeSubmitted.set(true);
    if (Object.values(this.financeErrors()).some(Boolean)) return;
    const draft = this.financeDraft();
    await this.run(this.store.updateFinance({
      ...draft,
      vatRate: Math.round(Number(draft.vatRate) * 100) / 100,
      currency: draft.currency.trim(),
      invoicePrefix: draft.invoicePrefix.trim(),
      invoiceNext: draft.invoiceNext,
      receiptPrefix: draft.receiptPrefix.trim(),
      receiptNext: draft.receiptNext,
      receiptFooter: draft.receiptFooter.trim(),
    }), () => this.saved('Finance and receipt settings saved.'));
  }

  async downloadBackup(): Promise<void> {
    if (!this.canExport() || !this.backupPreview()) return;
    await this.run(this.backup.download(), () => {
      this.saved('The workspace backup was downloaded.');
      void this.reload();
    });
  }

  chooseRestoreFile(event: Event): void {
    this.actionError.set('');
    this.restoreFile.set((event.target as HTMLInputElement).files?.[0] ?? null);
  }

  async restoreBackup(): Promise<void> {
    const file = this.restoreFile();
    if (!this.canExport() || !file) return;
    await this.run(this.backup.restore(file), (result) => this.restoreResult.set(result));
  }

  async reload(): Promise<void> {
    await firstValueFrom(this.store.load());
  }

  private saved(message: string): void {
    this.dismissDrawer();
    this.notice.set(message);
  }

  private dismissDrawer(): void {
    const openedFromAccountMenu = this.drawer() === 'profile' &&
      this.route.snapshot.queryParamMap.get('panel') === 'account';
    this.drawer.set(null);
    if (openedFromAccountMenu && !this.destroyRef.destroyed) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { panel: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  private async run<T>(request: Observable<T>, onSuccess?: (value: T) => void): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set('');
    try {
      const result = await firstValueFrom(request);
      onSuccess?.(result);
    } catch (error) {
      this.actionError.set(error instanceof ApiProblem ? error.text() : 'The request failed. Try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
