import {
  HttpBackend,
  HttpClient,
  HttpContextToken,
  HttpErrorResponse,
  HttpEvent,
  HttpInterceptorFn,
  HttpRequest
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import {
  Observable,
  catchError,
  finalize,
  from,
  map,
  shareReplay,
  switchMap,
  tap,
  throwError
} from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiError, ApiResponse } from './api.models';
import { ApiProblem, problemFromEnvelope } from './api-problem';
import { ApiSessionStore } from './api-session';
import { AuthSession } from './auth.models';

export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);
export const SESSION_EXPIRED_PARAM = 'expired';
const RETRIED_AFTER_REFRESH = new HttpContextToken<boolean>(() => false);

const API_BASE = environment.apiBaseUrl.replace(/\/+$/, '');

export function isApiRequest(url: string): boolean {
  return url === API_BASE || url.startsWith(`${API_BASE}/`);
}

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const store = inject(ApiSessionStore);

  if (
    !isApiRequest(request.url) ||
    request.context.get(SKIP_AUTH) ||
    request.headers.has('Authorization')
  ) {
    return next(request);
  }

  const token = store.accessToken();
  return token
    ? next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }))
    : next(request);
};

const pendingRefresh = new WeakMap<
  ApiSessionStore,
  { version: number; response: Observable<AuthSession> }
>();

export const apiErrorInterceptor: HttpInterceptorFn = (request, next) => {
  const store = inject(ApiSessionStore);
  const backend = inject(HttpBackend);
  const router = inject(Router, { optional: true });
  const version = store.version;

  return next(request).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || !isApiRequest(request.url)) {
        return throwError(() => error);
      }

      if (error.status === 401 && store.version === version) {
        if (canRefresh(request, store)) {
          return refreshSession(backend, store, version).pipe(
            switchMap((session) =>
              next(
                request.clone({
                  context: request.context.set(RETRIED_AFTER_REFRESH, true),
                  setHeaders: { Authorization: `Bearer ${session.accessToken}` }
                })
              )
            ),
            catchError((retryError: unknown) => {
              if (isUnauthorized(retryError) && store.version === version) {
                returnToSignIn(request, router, store);
              }
              return toProblem(retryError);
            })
          );
        }

        returnToSignIn(request, router, store);
      }

      return toProblem(error);
    })
  );
};

function canRefresh(request: HttpRequest<unknown>, store: ApiSessionStore): boolean {
  return (
    !!store.refreshTokenValue() &&
    !request.context.get(SKIP_AUTH) &&
    !request.context.get(RETRIED_AFTER_REFRESH)
  );
}

function isUnauthorized(error: unknown): boolean {
  if (error instanceof ApiProblem) return error.status === 401;
  return error instanceof HttpErrorResponse && error.status === 401;
}

function returnToSignIn(
  request: HttpRequest<unknown>,
  router: Router | null,
  store: ApiSessionStore
): void {
  if (request.context.get(SKIP_AUTH)) return;

  store.clear();
  if (!router) return;

  const current = router.url;
  if (current.startsWith('/login') || current.startsWith('/signup')) return;

  void router.navigate(['/login'], {
    queryParams: { returnUrl: current, [SESSION_EXPIRED_PARAM]: '1' }
  });
}

function refreshSession(
  backend: HttpBackend, store: ApiSessionStore, version: number,
): Observable<AuthSession> {
  const current = pendingRefresh.get(store);
  if (current?.version === version) return current.response;

  const refreshToken = store.refreshTokenValue();
  if (!refreshToken) {
    return throwError(() => new ApiProblem(401));
  }

  const http = new HttpClient(backend);
  const response = http
    .post<ApiResponse<AuthSession>>(`${API_BASE}/auth/refresh`, { refreshToken })
    .pipe(
      map((envelope) => {
        if (!envelope || !envelope.success || !envelope.data) {
          throw problemFromEnvelope(envelope?.message, envelope?.errors, envelope?.traceId, 401);
        }
        return envelope.data;
      }),
      tap((session) => {
        if (store.version !== version) {
          http.post(`${API_BASE}/auth/logout`, { refreshToken: session.refreshToken })
            .subscribe({ error: () => undefined });
          throw new ApiProblem(401);
        }
        store.update(session);
      }),
      finalize(() => {
        if (pendingRefresh.get(store)?.response === response) pendingRefresh.delete(store);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );

  pendingRefresh.set(store, { version, response });
  return response;
}

function toProblem(error: unknown): Observable<never> {
  if (error instanceof ApiProblem) return throwError(() => error);
  if (!(error instanceof HttpErrorResponse)) return throwError(() => new ApiProblem(null));

  const body = error.error;
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    return from(readBlobPayload(body)).pipe(
      switchMap((payload) => throwError(() => buildProblem(error, payload)))
    );
  }

  const payload =
    body === null || body === undefined
      ? null
      : typeof body === 'string'
        ? parsePayload(body)
        : (body as ErrorPayload);

  return throwError(() => buildProblem(error, payload));
}

async function readBlobPayload(body: Blob): Promise<ErrorPayload | null> {
  try {
    return parsePayload(await body.text());
  } catch {
    return null;
  }
}

function buildProblem(error: HttpErrorResponse, payload: ErrorPayload | null): ApiProblem {
  const status = error.status === 0 ? null : error.status;
  return problemFromEnvelope(
    payload?.message ?? null,
    payload?.errors ?? null,
    payload?.traceId ?? null,
    status
  );
}

interface ErrorPayload {
  message: string | null;
  errors: ApiError[] | null;
  traceId: string | null;
}

function parsePayload(value: string): ErrorPayload | null {
  try {
    const parsed = JSON.parse(value) as Partial<ErrorPayload>;
    return typeof parsed === 'object' && parsed !== null
      ? {
          message: parsed.message ?? null,
          errors: parsed.errors ?? null,
          traceId: parsed.traceId ?? null
        }
      : null;
  } catch {
    return null;
  }
}
