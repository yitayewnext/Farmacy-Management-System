import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BranchDirectoryStore } from './branch-directory';
import type { BranchDto } from './api/generated.models';
import { signInAs } from './testing/sign-in';

const location: BranchDto = {
  id: 'branch-1', name: 'Main pharmacy', code: 'BR-1', kind: 'branch', state: 'active',
  city: 'Addis Ababa', managerName: 'Manager', phone: '', address: '', hours: '', licenceNo: '',
  licenceExpiry: null, openedOn: '2026-12-01', staffCount: 3, stockUnits: 64, stockValue: 225.5
};

describe('BranchDirectoryStore', () => {
  let http: HttpTestingController;
  let store: BranchDirectoryStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(BranchDirectoryStore);
    signInAs();
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  it('lists server branch records and applies the response of a state change', async () => {
    const load = store.load();
    http.expectOne('/api/v1/branches').flush({ success: true, data: [location] });
    await load;
    expect(store.locations()[0]).toMatchObject({ manager: 'Manager', staffCount: 3, stockUnits: 64 });
    expect(store.activeCount()).toBe(1);
    expect(store.networkValue()).toBe(225.5);

    const pause = store.setBranchState(location.id, 'paused');
    const request = http.expectOne('/api/v1/branches/branch-1/state');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ state: 'paused' });
    expect(store.activeCount()).toBe(1);
    request.flush({ success: true, data: { ...location, state: 'paused' } });

    expect(await pause).toMatchObject({ ok: true, branchId: location.id });
    expect(store.activeCount()).toBe(0);
    expect(store.locations()[0]?.state).toBe('paused');
  });
});
