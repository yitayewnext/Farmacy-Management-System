import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthStore } from './auth';
import { BillingStore } from './billing';
import { BranchesStore } from './branches';
import { InventoryStore, daysUntil } from './inventory';
import { NOTIFICATION_READ_KEY, NotificationStore } from './notifications';
import { SettingsStore } from './settings';
import type { StaffRole } from './staff';
import { signInAs } from './testing/sign-in';

describe('notification center', () => {
  let store: NotificationStore;
  let auth: AuthStore;
  let settings: SettingsStore;
  let inventory: InventoryStore;
  let billing: BillingStore;
  let branches: BranchesStore;

  const login = (role: StaffRole = 'Super Admin'): void => {
    signInAs(role);
    expect(auth.isAuthenticated()).toBe(true);
  };

  const countKind = (kind: string): number =>
    store.items().filter((item) => item.kind === kind).length;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    store = TestBed.inject(NotificationStore);
    auth = TestBed.inject(AuthStore);
    settings = TestBed.inject(SettingsStore);
    inventory = TestBed.inject(InventoryStore);
    billing = TestBed.inject(BillingStore);
    branches = TestBed.inject(BranchesStore);
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('derives alerts from enabled sources for a Super Admin', () => {
    login();

    const expectedExpiry = inventory
      .batches()
      .filter((batch) => batch.qty > 0 && daysUntil(batch.expiry) <= 90).length;
    const pending = branches
      .requisitions()
      .filter((requisition) => requisition.status === 'Pending').length;

    expect(countKind('low-stock')).toBe(inventory.reorderRows().length);
    expect(countKind('expiry')).toBe(expectedExpiry);
    expect(countKind('claim')).toBe(billing.openClaims().length);
    expect(countKind('requisition')).toBe(0);
    expect(store.total()).toBeGreaterThan(0);
    expect(store.unreadCount()).toBe(store.total());

    const ranks = { danger: 0, warning: 1, info: 2 };
    const severityOrder = store.items().map((item) => ranks[item.severity]);
    expect(severityOrder).toEqual([...severityOrder].sort((a, b) => a - b));

    const expired = inventory
      .batches()
      .find((batch) => batch.qty > 0 && daysUntil(batch.expiry) < 0)!;
    const expiredItem = store.items().find((item) => item.id === `expiry:${expired.id}`);
    expect(expiredItem?.severity).toBe('danger');
    expect(expiredItem?.detail).toContain('Expired');
    expect(expiredItem?.meta).toBe('Quarantined batch');

    settings.toggleNotification('requisitions');
    expect(countKind('requisition')).toBe(pending);
  });

  it('respects the settings toggles per alert type', () => {
    login();
    expect(store.total()).toBeGreaterThan(0);

    settings.toggleNotification('lowStock');
    expect(countKind('low-stock')).toBe(0);

    settings.toggleNotification('expiry');
    expect(countKind('expiry')).toBe(0);

    settings.toggleNotification('claims');
    expect(countKind('claim')).toBe(0);
  });

  it('only surfaces alert types the signed-in role can act on', () => {
    login('Store Manager');
    expect(countKind('low-stock')).toBeGreaterThan(0);
    expect(countKind('expiry')).toBeGreaterThan(0);
    expect(countKind('claim')).toBe(0);

    settings.toggleNotification('requisitions');
    expect(countKind('requisition')).toBeGreaterThan(0);

    auth.logout();
    login('Dispensing Pharmacist / Cashier');
    expect(store.items()).toHaveLength(0);
  });

  it('marks single alerts read and keeps receipts per user across reloads', () => {
    login();
    const first = store.items()[0];
    expect(first).toBeDefined();

    const before = store.unreadCount();
    store.markRead(first.id);
    expect(store.isRead(first.id)).toBe(true);
    expect(store.unreadCount()).toBe(before - 1);
    expect(localStorage.getItem(NOTIFICATION_READ_KEY)).toContain(first.id);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    const reopened = TestBed.inject(NotificationStore);
    expect(reopened.isRead(first.id)).toBe(true);

    const reopenedAuth = TestBed.inject(AuthStore);
    reopenedAuth.logout();
    signInAs('Chief Pharmacist');
    expect(reopenedAuth.isAuthenticated()).toBe(true);
    expect(reopened.isRead(first.id)).toBe(false);
  });

  it('marks every current alert read', () => {
    login();
    expect(store.unreadCount()).toBeGreaterThan(0);

    store.markAllRead();

    expect(store.unreadCount()).toBe(0);
    expect(store.items().every((item) => store.isRead(item.id))).toBe(true);
  });
});
