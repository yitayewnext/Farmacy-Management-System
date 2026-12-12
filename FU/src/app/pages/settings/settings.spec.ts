import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signInAs } from '../../core/testing/sign-in';
import { SettingsComponent } from './settings';

describe('SettingsComponent', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('renders the account and settings actions when optional dates are missing', async () => {
    TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const { user } = signInAs();
    const fixture = TestBed.createComponent(SettingsComponent);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/v1/settings').flush({
      success: true,
      data: {
        pharmacy: { tradingName: 'Workspace Pharmacy', licenseExpiresAt: null },
        finance: { vatRate: 12.5, currency: 'Br', invoicePrefix: 'INV-', invoiceNext: 22 },
        lastBackupAt: null,
      },
    });
    http.expectOne('/api/v1/settings/preferences').flush({
      success: true,
      data: { sessionTimeoutMinutes: 30, lastPasswordChangeAt: null },
    });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.textContent).toContain('Licence expiry missing');
    expect(page.textContent).toContain(user.name);
    expect(page.textContent).toContain('INV-0022');
    expect(page.textContent).toContain('12.5%');
    const actions = Array.from(page.querySelectorAll<HTMLButtonElement>('.set-row'));
    const labels = actions.map((button) => button.querySelector('strong')?.textContent?.trim());
    expect(labels.filter((label) => label === 'Pharmacy profile')).toHaveLength(1);
    expect(labels.filter((label) => label === 'Finance & receipts')).toHaveLength(1);
    const edit = actions[labels.indexOf('Account settings')];
    expect(edit).toBeDefined();
    edit?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page.querySelector('[role="dialog"] h2')?.textContent).toBe('Edit profile');
    expect(page.querySelector<HTMLInputElement>('input[name="email"]')?.value).toBe(user.email);
    http.verify();
  });

  it('shows how each job went and updates a job after it is run by hand', async () => {
    TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    signInAs();
    const fixture = TestBed.createComponent(SettingsComponent);
    const http = TestBed.inject(HttpTestingController);
    const job = {
      name: 'alert-scan', title: 'Stock and licence scan', description: '', enabled: true, dueAt: '02:00',
      lastStatus: 'failed', lastStartedAt: '2026-12-11T02:00:00Z', lastFinishedAt: '2026-12-11T02:00:01Z',
      lastDetail: 'Failed (SqlException).'
    };
    const backup = { ...job, name: 'backup', title: 'Scheduled backup', enabled: false, lastStatus: null, lastStartedAt: null };

    const opened = fixture.componentInstance.openJobs();
    http.expectOne('/api/v1/jobs').flush({
      success: true, data: { schedulerEnabled: false, emailEnabled: false, jobs: [job, backup] }
    });
    await opened;
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.textContent).toContain('Failed (SqlException).');
    expect(page.textContent).toContain('Not configured');
    expect(page.textContent).toContain('The schedule is turned off');

    const ran = fixture.componentInstance.runJob(job);
    http.expectOne('/api/v1/jobs/alert-scan/run').flush({
      success: true, data: { ...job, lastStatus: 'succeeded', lastDetail: '3 open alerts: 1 new, 0 resolved.' }
    });
    await ran;
    fixture.detectChanges();
    expect(page.textContent).toContain('3 open alerts');
    expect(page.textContent).not.toContain('Failed (SqlException).');
  });

  it('restores a backup, explains what is left to do and then signs out', async () => {
    TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    signInAs();
    const fixture = TestBed.createComponent(SettingsComponent);
    const component = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    const opened = component.openBackup();
    http.expectOne('/api/v1/backup/preview').flush({
      success: true, data: { lastBackupAt: null, totalRecords: 1, sections: [] }
    });
    await opened;

    component.restoreFile.set(new File(['{}'], 'backup.json'));
    const restored = component.restoreBackup();
    const request = http.expectOne('/api/v1/backup/restore');
    expect((request.request.body as FormData).get('file')).toBeInstanceOf(File);
    request.flush({
      success: true,
      data: { backupTakenAt: '2026-12-11T02:00:00Z', totalRecords: 42, staffToInvite: 3, filesToCopy: 0 }
    });
    await restored;
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.textContent).toContain('42 records were restored');
    expect(page.textContent).toContain('3 staff need a new invitation');
    expect(page.textContent).not.toContain('upload folder');

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    component.closeDrawer();
    expect(component.auth.role()).not.toBe('Super Admin');
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});
