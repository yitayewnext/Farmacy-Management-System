import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { apiErrorInterceptor, authInterceptor } from './api/api.interceptors';
import type { RegistrationSummary } from './api/auth.models';
import { RegistrationStore, initialsOf } from './registrations';

const API = '/api/v1';

function envelope<T>(data: T) {
  return { success: true, data, message: null, errors: null, traceId: null };
}

function registration(
  overrides: Partial<RegistrationSummary> = {}
): RegistrationSummary {
  return {
    id: 'req-1',
    fullName: 'Hanna Tesfaye',
    email: 'hanna@ffs.et',
    phone: '+251 911 111 111',
    status: 'Pending',
    createdAt: '2026-12-01T09:00:00Z',
    decidedAt: null,
    reason: '',
    createdUserId: null,
    ...overrides
  };
}

function page<T>(items: T[]) {
  return {
    items,
    page: 1,
    pageSize: 200,
    totalCount: items.length,
    totalPages: 1,
    hasPrevious: false,
    hasNext: false
  };
}

describe('RegistrationStore', () => {
  let store: RegistrationStore;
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
    store = TestBed.inject(RegistrationStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('loads the review queue with the page size the API allows', () => {
    store.load();

    const request = http.expectOne(
      (req) => req.url === `${API}/auth/registrations`
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('pageSize')).toBe('200');

    request.flush(
      envelope(
        page([
          registration({ id: 'old', createdAt: '2026-11-01T09:00:00Z' }),
          registration({ id: 'new', createdAt: '2026-12-03T09:00:00Z' })
        ])
      )
    );

    expect(store.loaded()).toBe(true);
    expect(store.registrations().map((item) => item.id)).toEqual(['new', 'old']);
  });

  it('counts only pending requests for the tab badge', () => {
    store.load();
    http.expectOne((req) => req.url === `${API}/auth/registrations`).flush(
      envelope(
        page([
          registration({ id: 'a', status: 'Pending' }),
          registration({ id: 'b', status: 'Approved' }),
          registration({ id: 'c', status: 'Pending' })
        ])
      )
    );

    expect(store.pendingCount()).toBe(2);
    expect(store.pending().map((item) => item.id)).toEqual(['a', 'c']);
  });

  it('surfaces a readable message when the queue cannot be loaded', () => {
    store.load();
    http
      .expectOne((req) => req.url === `${API}/auth/registrations`)
      .flush(
        {
          success: false,
          data: null,
          message: 'You do not have permission to review requests.',
          errors: null,
          traceId: null
        },
        { status: 403, statusText: 'Forbidden' }
      );

    expect(store.loaded()).toBe(false);
    expect(store.error()).toBe('You do not have permission to review requests.');
  });

  it('approves a request and replaces the row with the server copy', async () => {
    store.load();
    http.expectOne((req) => req.url === `${API}/auth/registrations`).flush(
      envelope(page([registration()]))
    );

    const pending = firstValueFrom(
      store.decide('req-1', {
        approve: true,
        roleCode: 'DispensingPharmacist',
        branchId: 'branch-bole',
        temporaryPassword: 'Welcome#2026',
        reason: null
      })
    );

    const request = http.expectOne(`${API}/auth/registrations/req-1/decision`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      approve: true,
      roleCode: 'DispensingPharmacist',
      branchId: 'branch-bole',
      temporaryPassword: 'Welcome#2026',
      reason: null
    });

    request.flush(
      envelope(
        registration({
          status: 'Approved',
          decidedAt: '2026-12-04T10:00:00Z',
          createdUserId: 'usr-9'
        })
      )
    );

    const result = await pending;
    expect(result.ok).toBe(true);
    expect(store.registrations()[0].status).toBe('Approved');
    expect(store.registrations()[0].createdUserId).toBe('usr-9');
    expect(store.pendingCount()).toBe(0);
  });

  it('keeps the row untouched when a decision is rejected', async () => {
    store.load();
    http.expectOne((req) => req.url === `${API}/auth/registrations`).flush(
      envelope(page([registration()]))
    );

    const pending = firstValueFrom(store.decide('req-1', { approve: true }));

    http.expectOne(`${API}/auth/registrations/req-1/decision`).flush(
      {
        success: false,
        data: null,
        message: 'Choose a branch for this staff member.',
        errors: null,
        traceId: null
      },
      { status: 400, statusText: 'Bad Request' }
    );

    const result = await pending;
    expect(result).toEqual({
      ok: false,
      message: 'Choose a branch for this staff member.'
    });
    expect(store.registrations()[0].status).toBe('Pending');
  });

  it('does not refetch an already loaded queue unless forced', () => {
    store.load();
    http.expectOne((req) => req.url === `${API}/auth/registrations`).flush(
      envelope(page([]))
    );

    store.load();
    http.expectNone((req) => req.url === `${API}/auth/registrations`);

    store.load(true);
    http.expectOne((req) => req.url === `${API}/auth/registrations`).flush(
      envelope(page([]))
    );
  });

  it('builds a two-letter monogram for the drawer avatar', () => {
    expect(initialsOf('Hanna Tesfaye')).toBe('HT');
    expect(initialsOf('Abebe')).toBe('A');
    expect(initialsOf('  ')).toBe('');
  });
});
