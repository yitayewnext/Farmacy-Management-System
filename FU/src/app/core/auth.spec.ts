import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from './auth';
import { SECTION_PERMISSIONS } from './access';
import { authInterceptor, apiErrorInterceptor } from './api/api.interceptors';
import { API_SESSION_KEY } from './api/api-session';
import type { ApiUserProfile, AuthSession } from './api/auth.models';
import { signInAs } from './testing/sign-in';

const API = '/api/v1';

function profile(overrides: Partial<ApiUserProfile> = {}): ApiUserProfile {
  return {
    id: 'usr-1',
    code: 'EMP-001',
    name: 'Yitayew A.',
    email: 'yitayew@ffs.et',
    phone: '+251 900 000 000',
    roleCode: 'SuperAdmin',
    roleName: 'Super Admin',
    branchId: 'branch-bole',
    branchName: 'Bole',
    status: 'Active',
    initials: 'YA',
    twoFactorEnabled: false,
    lastActiveAt: null,
    startedAt: '2026-01-01',
    permissions: ['settings.manage'],
    ...overrides
  };
}

function session(overrides: Partial<ApiUserProfile> = {}): AuthSession {
  return {
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    user: profile(overrides)
  };
}

function envelope<T>(data: T) {
  return { success: true, data, message: null, errors: null, traceId: null };
}

describe('AuthStore', () => {
  let auth: AuthStore;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])),
        provideHttpClientTesting()
      ]
    });
    auth = TestBed.inject(AuthStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('starts unauthenticated', () => {
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.ensureValid()).toBe(false);
    expect(auth.currentMember()).toBeNull();
  });

  it('signs in with API credentials and stores the session', async () => {
    const pending = firstValueFrom(auth.login(' yitayew@ffs.et ', 'Admin#2026', true));

    const request = http.expectOne(`${API}/auth/login`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      email: 'yitayew@ffs.et',
      password: 'Admin#2026',
      rememberMe: true
    });

    request.flush(envelope({ requiresTwoFactor: false, challengeToken: null, session: session() }));
    const result = await pending;

    expect(result).toEqual({ ok: true });
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.role()).toBe('Super Admin');
    expect(auth.has('settings.manage')).toBe(true);
    expect(localStorage.getItem(API_SESSION_KEY)).toBeTruthy();
  });

  it('completes a two-factor challenge with the challenge token', async () => {
    const pending = firstValueFrom(auth.login('yitayew@ffs.et', 'Admin#2026', true));
    http
      .expectOne(`${API}/auth/login`)
      .flush(envelope({ requiresTwoFactor: true, challengeToken: 'challenge-1', session: null }));

    const challenge = await pending;
    expect(challenge).toEqual({
      ok: false,
      twoFactor: true,
      message: 'Enter the 6-digit code from your authenticator app.'
    });
    expect(auth.isAuthenticated()).toBe(false);

    const verify = firstValueFrom(auth.verifyTwoFactor('123456'));
    const request = http.expectOne(`${API}/auth/login/two-factor`);
    expect(request.request.body).toEqual({ challengeToken: 'challenge-1', code: '123456' });
    request.flush(envelope(session()));

    expect(await verify).toEqual({ ok: true });
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('rejects a code when no challenge is pending', async () => {
    const result = await firstValueFrom(auth.verifyTwoFactor('123456'));
    expect(result).toEqual({
      ok: false,
      message: 'Sign in with your password again to continue.'
    });
  });

  it('surfaces the server message when credentials are rejected', async () => {
    const pending = firstValueFrom(auth.login('yitayew@ffs.et', 'wrong-password', true));
    http.expectOne(`${API}/auth/login`).flush(
      {
        success: false,
        data: null,
        message: 'Email or password is incorrect.',
        errors: null,
        traceId: 'trace-1'
      },
      { status: 401, statusText: 'Unauthorized' }
    );

    expect(await pending).toEqual({ ok: false, message: 'Email or password is incorrect.' });
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('signs out, revokes the refresh token and clears storage', () => {
    signInAs();

    auth.logout();

    const request = http.expectOne(`${API}/auth/logout`);
    expect(request.request.body).toEqual({ refreshToken: 'test-refresh-usr-super' });
    request.flush(envelope(null));

    expect(auth.isAuthenticated()).toBe(false);
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull();
    expect(sessionStorage.getItem(API_SESSION_KEY)).toBeNull();
  });

  it('revokes a late refresh response without restoring a signed-out session', async () => {
    signInAs();
    const pending = firstValueFrom(TestBed.inject(HttpClient).get(`${API}/settings`));
    http.expectOne(`${API}/settings`).flush(null, { status: 401, statusText: 'Unauthorized' });
    const refresh = http.expectOne(`${API}/auth/refresh`);

    auth.logout();
    http.expectOne(`${API}/auth/logout`).flush(envelope(null));
    refresh.flush(envelope(session()));
    const lateLogout = http.expectOne(`${API}/auth/logout`);
    expect(lateLogout.request.body).toEqual({ refreshToken: 'refresh-1' });
    lateLogout.flush(envelope(null));

    await expect(pending).rejects.toMatchObject({ status: 401 });
    expect(auth.hasSession()).toBe(false);
  });

  it('posts a password change with the bearer token', async () => {
    signInAs();

    const pending = firstValueFrom(auth.changePassword('Admin#2026', 'Better#2026'));
    const request = http.expectOne(`${API}/auth/change-password`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-access-usr-super');
    expect(request.request.body).toEqual({
      currentPassword: 'Admin#2026',
      newPassword: 'Better#2026'
    });
    request.flush(envelope(null));

    expect(await pending).toEqual({ ok: true });
  });

  it('returns the server message when the password change is rejected', async () => {
    signInAs();

    const pending = firstValueFrom(auth.changePassword('wrong-password', 'Better#2026'));
    http.expectOne(`${API}/auth/change-password`).flush(
      {
        success: false,
        data: null,
        message: 'The current password is incorrect.',
        errors: null,
        traceId: 'trace-2'
      },
      { status: 400, statusText: 'Bad Request' }
    );

    expect(await pending).toEqual({
      ok: false,
      message: 'The current password is incorrect.'
    });
  });

  it('starts two-step setup from the server', async () => {
    signInAs();

    const pending = firstValueFrom(auth.startTwoFactorSetup());
    http.expectOne(`${API}/auth/two-factor/setup`).flush(
      envelope({ secret: 'JBSWY3DPEHPK3PXP', otpAuthUri: 'otpauth://totp/FFS:yitayew@ffs.et' })
    );

    expect(await pending).toEqual({
      secret: 'JBSWY3DPEHPK3PXP',
      otpAuthUri: 'otpauth://totp/FFS:yitayew@ffs.et'
    });
  });

  it('enables two-step verification and refreshes the profile', async () => {
    signInAs();

    const pending = firstValueFrom(auth.enableTwoFactor('123456'));
    const enable = http.expectOne(`${API}/auth/two-factor/enable`);
    expect(enable.request.body).toEqual({ code: '123456' });
    enable.flush(envelope({ recoveryCodes: ['AAAA-BBBB', 'CCCC-DDDD'] }));

    http.expectOne(`${API}/auth/me`).flush(envelope(profile({ twoFactorEnabled: true })));

    expect(await pending).toEqual({ ok: true, recoveryCodes: ['AAAA-BBBB', 'CCCC-DDDD'] });
    expect(auth.twoFactorEnabled()).toBe(true);
  });

  it('disables two-step verification with password and code', async () => {
    signInAs();

    const pending = firstValueFrom(auth.disableTwoFactor('Admin#2026', '123456'));
    const disable = http.expectOne(`${API}/auth/two-factor/disable`);
    expect(disable.request.body).toEqual({ password: 'Admin#2026', code: '123456' });
    disable.flush(envelope(null));

    http.expectOne(`${API}/auth/me`).flush(envelope(profile({ twoFactorEnabled: false })));

    expect(await pending).toEqual({ ok: true });
    expect(auth.twoFactorEnabled()).toBe(false);
  });

  it('submits a public registration request without a bearer token', async () => {
    const pending = firstValueFrom(
      auth.submitRegistration({
        fullName: 'Hanna T.',
        email: 'hanna@ffs.et',
        phone: '+251 911 111 111',
        password: 'Secret#2026'
      })
    );

    const request = http.expectOne(`${API}/auth/registrations`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.body).toEqual({
      fullName: 'Hanna T.',
      email: 'hanna@ffs.et',
      phone: '+251 911 111 111',
      password: 'Secret#2026'
    });

    request.flush(envelope({ id: 'req-1', status: 'Pending' }));

    expect(await pending).toEqual({ id: 'req-1', status: 'Pending' });
  });

  it('reports the server message when a registration email is already taken', async () => {
    const pending = firstValueFrom(
      auth.submitRegistration({
        fullName: 'Hanna T.',
        email: 'taken@ffs.et',
        phone: '+251 911 111 111',
        password: 'Secret#2026'
      })
    );

    const request = http.expectOne(`${API}/auth/registrations`);
    request.flush(
      {
        success: false,
        data: null,
        message: 'An account or pending request already uses this email.',
        errors: null,
        traceId: null
      },
      { status: 409, statusText: 'Conflict' }
    );

    await expect(pending).rejects.toMatchObject({ status: 409 });
  });

  it('creates the first administrator and stores the session', async () => {
    const pending = firstValueFrom(
      auth.bootstrap({
        pharmacyLegalName: 'Abebe Pharmacy PLC',
        pharmacyTradingName: '',
        tin: '',
        licenseNumber: '',
        phone: '',
        email: 'owner@ffs.et',
        address: '',
        branchName: 'Bole Main',
        branchCode: 'BR-01',
        city: 'Addis Ababa',
        adminName: 'Yitayew A.',
        adminEmail: 'owner@ffs.et',
        adminPassword: 'Admin#2026'
      })
    );

    const request = http.expectOne(`${API}/auth/bootstrap`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush(envelope(session({ email: 'owner@ffs.et' })));

    expect(await pending).toEqual({ ok: true });
    expect(auth.hasSession()).toBe(true);
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('reads the bootstrap status without a bearer token', async () => {
    const pending = firstValueFrom(auth.bootstrapStatus());

    const request = http.expectOne(`${API}/auth/bootstrap/status`);
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush(envelope({ isInitialized: false, userCount: 0 }));

    expect(await pending).toEqual({ ok: true, initialized: false });
  });

  it('treats a lapsed access token as a live session so the interceptor can refresh', () => {
    localStorage.setItem(
      API_SESSION_KEY,
      JSON.stringify({
        ...session(),
        accessTokenExpiresAt: new Date(Date.now() - 60_000).toISOString(),
        remember: true
      })
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])),
        provideHttpClientTesting()
      ]
    });
    const store = TestBed.inject(AuthStore);

    expect(store.isAuthenticated()).toBe(true);
    expect(store.ensureValid()).toBe(true);
  });

  it('enforces section access from the role matrix', () => {
    signInAs('Store Manager');
    expect(auth.canAny(SECTION_PERMISSIONS.inventory)).toBe(true);
    expect(auth.canAny(SECTION_PERMISSIONS.dispensing)).toBe(false);
    expect(auth.canAny(SECTION_PERMISSIONS.billing)).toBe(false);

    signInAs('Dispensing Pharmacist / Cashier');
    expect(auth.canAny(SECTION_PERMISSIONS.dispensing)).toBe(true);
    expect(auth.canAny(SECTION_PERMISSIONS.staff)).toBe(false);
  });
});
