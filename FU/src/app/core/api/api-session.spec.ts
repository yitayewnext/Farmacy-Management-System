import { AuthSession } from './auth.models';
import { API_SESSION_KEY, ApiSessionStore } from './api-session';

function session(expiresInMs = 60_000, accessToken = 'access-1'): AuthSession {
  return {
    accessToken,
    refreshToken: 'refresh-1',
    accessTokenExpiresAt: new Date(Date.now() + expiresInMs).toISOString(),
    user: {
      id: '1',
      code: 'ADM-1',
      name: 'Selam Tesfaye',
      email: 'selam@ffs.test',
      phone: '+251911000000',
      roleCode: 'SuperAdmin',
      roleName: 'Super Admin',
      branchId: null,
      branchName: null,
      status: 'Active',
      initials: 'ST',
      twoFactorEnabled: false,
      lastActiveAt: null,
      startedAt: '2026-01-01',
      permissions: ['manage.staff']
    }
  };
}

describe('ApiSessionStore', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('keeps remembered sessions in localStorage', () => {
    const store = new ApiSessionStore();
    store.save(session(), true);

    expect(localStorage.getItem(API_SESSION_KEY)).toBeTruthy();
    expect(sessionStorage.getItem(API_SESSION_KEY)).toBeNull();
    expect(store.accessToken()).toBe('access-1');
    expect(store.user()?.name).toBe('Selam Tesfaye');
    expect(store.isAuthenticated()).toBe(true);
    expect(store.remember()).toBe(true);
  });

  it('keeps non-remembered sessions in sessionStorage only', () => {
    const store = new ApiSessionStore();
    store.save(session(), false);

    expect(sessionStorage.getItem(API_SESSION_KEY)).toBeTruthy();
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull();
  });

  it('restores a saved session on construction', () => {
    new ApiSessionStore().save(session(), true);

    const restored = new ApiSessionStore();
    expect(restored.session()?.refreshToken).toBe('refresh-1');
    expect(restored.isAuthenticated()).toBe(true);
  });

  it('keeps the original storage choice when the session is refreshed', () => {
    const store = new ApiSessionStore();
    store.save(session(), false);
    store.update(session(120_000, 'access-2'));

    expect(store.accessToken()).toBe('access-2');
    expect(sessionStorage.getItem(API_SESSION_KEY)).toContain('access-2');
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull();
  });

  it('treats an expired access token as signed out', () => {
    const store = new ApiSessionStore();
    store.save(session(-1_000), true);

    expect(store.isAuthenticated()).toBe(false);
  });

  it('clears both storages and memory on sign out', () => {
    const store = new ApiSessionStore();
    store.save(session(), true);
    store.clear();

    expect(store.session()).toBeNull();
    expect(store.accessToken()).toBeNull();
    expect(store.isAuthenticated()).toBe(false);
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull();
    expect(sessionStorage.getItem(API_SESSION_KEY)).toBeNull();
  });

  it('discards a corrupted stored session', () => {
    localStorage.setItem(API_SESSION_KEY, '{not-json');
    const store = new ApiSessionStore();

    expect(store.session()).toBeNull();
    expect(localStorage.getItem(API_SESSION_KEY)).toBeNull();
  });

  it('does not collide with the demo session key', () => {
    new ApiSessionStore().save(session(), true);
    expect(localStorage.getItem('ap-admin-session')).toBeNull();
  });
});
