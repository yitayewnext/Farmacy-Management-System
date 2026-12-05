import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { BackupService } from './backup';
import type { OrganizationSettingsDto } from './api/generated.models';
import { roundToMode, SettingsStore } from './settings';
import { signInAs } from './testing/sign-in';

const API = '/api/v1';
const organization: OrganizationSettingsDto = {
  pharmacy: {
    legalName: 'Test Pharmacy', tradingName: 'Test', tin: '', licenseNumber: '',
    licenseExpiresAt: null, phone: '', email: '', address: ''
  },
  finance: {
    vatRate: 15, currency: 'Br', rounding: 'none', invoicePrefix: 'INV-',
    invoiceNext: 21, receiptPrefix: 'RCT-', receiptNext: 34, receiptFooter: ''
  },
  lastBackupAt: '2026-11-19T08:00:00.000Z'
};

function envelope<T>(data: T) {
  return { success: true, data, message: null, errors: null, traceId: null };
}

describe('workspace settings and backup', () => {
  let http: HttpTestingController;
  let store: SettingsStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(SettingsStore);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  it('loads the organization, document counters and preferences from the API', async () => {
    const pending = firstValueFrom(store.load());
    expect(store.loading()).toBe(true);
    http.expectOne(`${API}/settings`).flush(envelope(organization));
    http.expectOne(`${API}/settings/preferences`).flush(envelope({
      lowStock: false, expiry: true, transfers: true, claims: false, requisitions: true,
      dailySummary: false, weeklyReport: true, sessionTimeoutMinutes: 60,
      lastPasswordChangeAt: '2026-11-01'
    }));
    await pending;

    expect(store.loading()).toBe(false);
    expect(store.pharmacy().tradingName).toBe('Test');
    expect(store.licenseStatus()).toBe('missing');
    expect(store.nextInvoiceNumber()).toBe('INV-0021');
    expect(store.nextReceiptNumber()).toBe('RCT-0034');
    expect(store.lastBackupAt()).toBe(organization.lastBackupAt);
    expect(store.notifications().lowStock).toBe(false);
    expect(store.security().sessionTimeout).toBe(60);
  });

  it('updates finance from the saved server response', async () => {
    const pending = firstValueFrom(store.updateFinance({ vatRate: 12.5, invoicePrefix: 'TAX-' }));
    const request = http.expectOne(`${API}/settings/finance`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toMatchObject({ vatRate: 12.5, invoicePrefix: 'TAX-' });
    expect(store.finance().vatRate).toBe(15);
    request.flush(envelope({
      ...organization,
      finance: { ...organization.finance, vatRate: 12.5, invoicePrefix: 'TAX-' }
    }));
    await pending;
    expect(store.nextInvoiceNumber()).toBe('TAX-0021');
    expect(store.finance().vatRate).toBe(12.5);
  });

  it('retains the current settings when the server rejects an update', async () => {
    const pending = firstValueFrom(store.updatePharmacy({ legalName: 'Rejected' }));
    const request = http.expectOne(`${API}/settings/pharmacy`);
    expect(request.request.body.licenseExpiresAt).toBeNull();
    request.flush(null, { status: 403, statusText: 'Forbidden' });
    await expect(pending).rejects.toMatchObject({ status: 403 });
    expect(store.pharmacy().legalName).toBe('');
  });

  it('updates the signed-in profile using the server response', async () => {
    const session = signInAs();
    const draft = { name: 'Updated name', email: session.user.email, phone: '+251 900 000 001' };
    const pending = firstValueFrom(store.updateProfile(draft));
    const request = http.expectOne(`${API}/settings/profile`);
    expect(request.request.method).toBe('PUT');
    request.flush(envelope({ ...session.user, ...draft }));
    await pending;
    expect(store.profile()).toMatchObject({ ...draft, firstName: 'Updated' });
  });

  it('derives licence status from the dates returned by the API', async () => {
    for (const [days, expected] of [[200, 'valid'], [30, 'expiring'], [-1, 'expired']] as const) {
      const date = new Date();
      date.setDate(date.getDate() + days);
      const licenseExpiresAt = date.toISOString().slice(0, 10);
      const pending = firstValueFrom(store.updatePharmacy({ licenseExpiresAt }));
      http.expectOne(`${API}/settings/pharmacy`).flush(envelope({
        ...organization, pharmacy: { ...organization.pharmacy, licenseExpiresAt }
      }));
      await pending;
      expect(store.licenseStatus()).toBe(expected);
    }
  });

  it('formats numbering previews and rounds money with the configured modes', () => {
    expect(store.documentNumber('INV-2026', 7)).toBe('INV-2026-0007');
    expect(store.documentNumber('RCT-2026/', 1208)).toBe('RCT-2026/1208');
    expect(roundToMode(12.344, 'none')).toBe(12.34);
    expect(roundToMode(12.34, '0.05')).toBe(12.35);
    expect(roundToMode(12.34, '0.10')).toBe(12.3);
    expect(roundToMode(12.34, '0.50')).toBe(12.5);
    expect(roundToMode(12.51, '1')).toBe(13);
  });

  it('shows the counts returned by the backup preview endpoint', async () => {
    const preview = { lastBackupAt: null, totalRecords: 3, sections: [{ label: 'Medicines', count: 3 }] };
    const pending = firstValueFrom(TestBed.inject(BackupService).preview());
    http.expectOne(`${API}/backup/preview`).flush(envelope(preview));
    expect(await pending).toEqual(preview);
  });
});
