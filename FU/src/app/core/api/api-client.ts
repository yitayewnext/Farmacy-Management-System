import { HttpClient, HttpContext, HttpHeaders, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, defer, expand, map, reduce } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiParams, ApiResponse, MAX_PAGE_SIZE, PagedResult } from './api.models';
import { ApiProblem, problemFromEnvelope } from './api-problem';
import { SKIP_AUTH } from './api.interceptors';

export interface ApiRequestOptions {
  params?: ApiParams;
  headers?: Record<string, string>;
  skipAuth?: boolean;
}

export function unwrapEnvelope<T>(envelope: ApiResponse<T> | null | undefined): T {
  if (!envelope || typeof envelope.success !== 'boolean') {
    throw new ApiProblem(502);
  }

  if (!envelope.success) {
    throw problemFromEnvelope(envelope.message, envelope.errors, envelope.traceId, 400);
  }

  return envelope.data as T;
}

export function toHttpParams(params?: ApiParams): HttpParams {
  let result = new HttpParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === null || value === undefined) continue;
    result = result.set(key, String(value));
  }
  return result;
}

export function fileNameFrom(response: HttpResponse<unknown>, fallback: string): string {
  const header = response.headers.get('content-disposition') ?? '';
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      return encoded[1].trim();
    }
  }

  const quoted = /filename="?([^";]+)"?/i.exec(header);
  return quoted?.[1]?.trim() || fallback;
}

export function saveBlob(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl.replace(/\/+$/, '');

  get<T>(path: string, options?: ApiRequestOptions): Observable<T> {
    return this.unwrap(
      this.http.get<ApiResponse<T>>(this.url(path), this.requestOptions(options))
    );
  }

  post<T>(path: string, body: unknown = null, options?: ApiRequestOptions): Observable<T> {
    return this.unwrap(
      this.http.post<ApiResponse<T>>(this.url(path), body, this.requestOptions(options))
    );
  }

  put<T>(path: string, body: unknown, options?: ApiRequestOptions): Observable<T> {
    return this.unwrap(
      this.http.put<ApiResponse<T>>(this.url(path), body, this.requestOptions(options))
    );
  }

  patch<T>(path: string, body: unknown, options?: ApiRequestOptions): Observable<T> {
    return this.unwrap(
      this.http.patch<ApiResponse<T>>(this.url(path), body, this.requestOptions(options))
    );
  }

  delete<T>(path: string, options?: ApiRequestOptions): Observable<T> {
    return this.unwrap(
      this.http.delete<ApiResponse<T>>(this.url(path), this.requestOptions(options))
    );
  }

  execute(path: string, body: unknown = null, options?: ApiRequestOptions): Observable<void> {
    return this.post<null>(path, body, options).pipe(map(() => undefined));
  }

  paged<T>(path: string, options?: ApiRequestOptions): Observable<PagedResult<T>> {
    return this.get<PagedResult<T>>(path, options);
  }

  allPages<T>(path: string, options?: ApiRequestOptions): Observable<T[]> {
    const request = (page: number) => this.paged<T>(path, {
      ...options,
      params: { ...options?.params, page, pageSize: MAX_PAGE_SIZE }
    });
    return defer(() => request(1).pipe(
      expand((page) => page.hasNext ? request(page.page + 1) : EMPTY),
      reduce((items, page) => {
        items.push(...page.items);
        return items;
      }, [] as T[])
    ));
  }

  upload<T>(
    path: string,
    file: File | Blob,
    fileName = file instanceof File ? file.name : 'upload',
    field = 'file',
    options?: ApiRequestOptions
  ): Observable<T> {
    const data = new FormData();
    data.append(field, file, fileName);
    return this.unwrap(
      this.http.post<ApiResponse<T>>(this.url(path), data, this.requestOptions(options))
    );
  }

  blob(path: string, options?: ApiRequestOptions): Observable<Blob> {
    return this.http.get(this.url(path), {
      ...this.requestOptions(options),
      responseType: 'blob'
    });
  }

  download(path: string, fallbackName = 'download', options?: ApiRequestOptions): Observable<void> {
    return this.http
      .get(this.url(path), {
        ...this.requestOptions(options),
        observe: 'response',
        responseType: 'blob'
      })
      .pipe(
        map((response) => {
          saveBlob(response.body ?? new Blob(), fileNameFrom(response, fallbackName));
        })
      );
  }

  private unwrap<T>(request: Observable<ApiResponse<T>>): Observable<T> {
    return request.pipe(map((envelope) => unwrapEnvelope(envelope)));
  }

  private url(path: string): string {
    return /^https?:\/\//i.test(path)
      ? path
      : `${this.baseUrl}/${path.replace(/^\/+/, '')}`;
  }

  private requestOptions(options?: ApiRequestOptions) {
    let headers = new HttpHeaders();
    for (const [key, value] of Object.entries(options?.headers ?? {})) {
      headers = headers.set(key, value);
    }

    let context = new HttpContext();
    if (options?.skipAuth) {
      context = context.set(SKIP_AUTH, true);
    }

    return { params: toHttpParams(options?.params), headers, context };
  }
}
