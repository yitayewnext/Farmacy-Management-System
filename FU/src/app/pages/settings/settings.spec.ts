import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';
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
});
