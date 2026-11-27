import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ApiProblem } from './api-problem';
import { ApiSessionStore } from './api-session';
import { SKIP_AUTH, apiErrorInterceptor, authInterceptor } from './api.interceptors';
import { AuthSession } from './auth.models';
import { ERROR_COPY } from './error-copy';

interface Navigation {
  commands: readonly unknown[];
  queryParams?: Record<string, string>;
}

function session(accessToken: string, expiresInMs = 60_000): AuthSession {
  return {
    accessToken,
    refreshToken: 'refresh-1',
    accessTokenExpiresAt: new Date(Date.now() + expiresInMs).toISOString(),
    user: {
      id: '1',
      code: 'ADM-1',
      name: 'Selma Tesfaye',
      email: 'selma@ffs.test',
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
      permissions: []
    }
  };
}

describe('api interceptors', () => {
  let http: HttpClient;
  let controller: HttpTestingController;
  let store: ApiSessionStore;
  let navigations: Navigation[];

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    navigations = [];

    const router = {
      url: '/inventory/catalog',
      navigate: (commands: readonly unknown[], extras?: { queryParams?: Record<string, string> }) => {
        navigations.push({ commands, queryParams: extras?.queryParams });
        return Promise.resolve(true);
      }
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: router as unknown as Router }
      ]
    });

    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
    store = TestBed.inject(ApiSessionStore);
  });

  afterEach(() => controller.verify());

  it('attaches the bearer token to API requests', () => {
    store.save(session('access-1'), false);
    let received = 0;

    http.get('/api/v1/auth/me').subscribe(() => (received += 1));

    const request = controller.expectOne('/api/v1/auth/me');
    expect(request.request.headers.get('Authorization')).toBe('Bearer access-1');
    request.flush({ success: true, data: {}, message: null, errors: null, traceId: null });
    expect(received).toBe(1);
  });

  it('refreshes once on 401 and retries with the new token', () => {
    store.save(session('access-1'), false);
    let payload: unknown = null;

    http.get('/api/v1/inventory/kpis').subscribe((value) => (payload = value));

    controller
      .expectOne('/api/v1/inventory/kpis')
      .flush(
        { success: false, data: null, message: 'Session expired.', errors: null, traceId: 't' },
        { status: 401, statusText: 'Unauthorized' }
      );

    const refresh = controller.expectOne('/api/v1/auth/refresh');
    expect(refresh.request.body).toEqual({ refreshToken: 'refresh-1' });
    refresh.flush({
      success: true,
      data: session('access-2'),
      message: null,
      errors: null,
      traceId: null
    });

    const retry = controller.expectOne('/api/v1/inventory/kpis');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer access-2');
    retry.flush({ success: true, data: { total: 4 }, message: null, errors: null, traceId: null });

    expect(payload).toEqual({
      success: true,
      data: { total: 4 },
      message: null,
      errors: null,
      traceId: null
    });
    expect(store.accessToken()).toBe('access-2');
  });

  it('clears the session and returns to sign-in when the refresh is rejected', () => {
    store.save(session('access-1'), false);
    let problem: unknown = null;

    http.get('/api/v1/auth/me').subscribe({ error: (error) => (problem = error) });

    controller
      .expectOne('/api/v1/auth/me')
      .flush(
        { success: false, data: null, message: null, errors: null, traceId: null },
        { status: 401, statusText: 'Unauthorized' }
      );

    controller
      .expectOne('/api/v1/auth/refresh')
      .flush(
        { success: false, data: null, message: null, errors: null, traceId: null },
        { status: 401, statusText: 'Unauthorized' }
      );

    expect(problem).toBeInstanceOf(ApiProblem);
    expect((problem as ApiProblem).status).toBe(401);
    expect(store.session()).toBeNull();
    expect(navigations).toEqual([
      {
        commands: ['/login'],
        queryParams: { returnUrl: '/inventory/catalog', expired: '1' }
      }
    ]);
  });

  it('returns to sign-in when a 401 arrives without a refresh token', () => {
    store.save({ ...session('access-1'), refreshToken: '' }, false);
    let problem: unknown = null;

    http.get('/api/v1/inventory/kpis').subscribe({ error: (error) => (problem = error) });

    controller
      .expectOne('/api/v1/inventory/kpis')
      .flush(
        { success: false, data: null, message: null, errors: null, traceId: null },
        { status: 401, statusText: 'Unauthorized' }
      );

    controller.expectNone('/api/v1/auth/refresh');
    expect(problem).toBeInstanceOf(ApiProblem);
    expect(store.session()).toBeNull();
    expect(navigations).toHaveLength(1);
    expect(navigations[0].commands).toEqual(['/login']);
  });

  it('returns to sign-in when the retried request is rejected again', () => {
    store.save(session('access-1'), false);
    let problem: unknown = null;

    http.get('/api/v1/inventory/kpis').subscribe({ error: (error) => (problem = error) });

    controller
      .expectOne('/api/v1/inventory/kpis')
      .flush(
        { success: false, data: null, message: null, errors: null, traceId: null },
        { status: 401, statusText: 'Unauthorized' }
      );

    controller.expectOne('/api/v1/auth/refresh').flush({
      success: true,
      data: session('access-2'),
      message: null,
      errors: null,
      traceId: null
    });

    controller
      .expectOne('/api/v1/inventory/kpis')
      .flush(
        { success: false, data: null, message: null, errors: null, traceId: null },
        { status: 401, statusText: 'Unauthorized' }
      );

    expect(problem).toBeInstanceOf(ApiProblem);
    expect((problem as ApiProblem).status).toBe(401);
    expect(store.session()).toBeNull();
    expect(navigations).toHaveLength(1);
    expect(navigations[0].commands).toEqual(['/login']);
  });

  it('turns HTTP failures into ApiProblem with localized copy', () => {
    store.save(session('access-1'), false);
    let problem: unknown = null;

    http.get('/api/v1/staff').subscribe({ error: (error) => (problem = error) });

    controller
      .expectOne('/api/v1/staff')
      .flush(
        {
          success: false,
          data: null,
          message: 'You do not have permission to perform this action.',
          errors: null,
          traceId: 'trace-3'
        },
        { status: 403, statusText: 'Forbidden' }
      );

    expect(problem).toBeInstanceOf(ApiProblem);
    const apiProblem = problem as ApiProblem;
    expect(apiProblem.status).toBe(403);
    expect(apiProblem.traceId).toBe('trace-3');
    expect(apiProblem.copy.en).toBe('You do not have permission to perform this action.');
    expect(apiProblem.copy.am).toBe(ERROR_COPY.forbidden.am);
    expect(navigations).toHaveLength(0);
  });

  it('does not attach credentials or refresh anonymous requests', () => {
    store.save(session('access-1'), false);
    let problem: unknown = null;

    http
      .post(
        '/api/v1/auth/login',
        { email: 'a@b.test', password: 'wrong' },
        { context: new HttpContext().set(SKIP_AUTH, true) }
      )
      .subscribe({ error: (error) => (problem = error) });

    const login = controller.expectOne('/api/v1/auth/login');
    expect(login.request.headers.has('Authorization')).toBe(false);
    login.flush(
      { success: false, data: null, message: 'Email or password is incorrect.', errors: null, traceId: null },
      { status: 401, statusText: 'Unauthorized' }
    );

    controller.expectNone('/api/v1/auth/refresh');
    expect(problem).toBeInstanceOf(ApiProblem);
    expect((problem as ApiProblem).copy.en).toBe('Email or password is incorrect.');
    expect(store.accessToken()).toBe('access-1');
    expect(navigations).toHaveLength(0);
  });
});
