import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ApiUserProfile,
  AuthSession,
  BootstrapRequest,
  BootstrapStatus,
  LoginRequest,
  LoginResult,
  PublicRegistrationRequest,
  RegistrationDecisionRequest,
  RegistrationSubmitted,
  RegistrationSummary,
  TwoFactorEnabled,
  TwoFactorLoginRequest,
  TwoFactorSetup
} from './auth.models';
import { ApiClient } from './api-client';
import { PageQuery, PagedResult } from './api.models';

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly api = inject(ApiClient);

  bootstrapStatus(): Observable<BootstrapStatus> {
    return this.api.get<BootstrapStatus>('auth/bootstrap/status', { skipAuth: true });
  }

  bootstrap(request: BootstrapRequest): Observable<AuthSession> {
    return this.api.post<AuthSession>('auth/bootstrap', request, { skipAuth: true });
  }

  login(request: LoginRequest): Observable<LoginResult> {
    return this.api.post<LoginResult>('auth/login', request, { skipAuth: true });
  }

  verifyTwoFactor(request: TwoFactorLoginRequest): Observable<AuthSession> {
    return this.api.post<AuthSession>('auth/login/two-factor', request, { skipAuth: true });
  }

  refresh(refreshToken: string): Observable<AuthSession> {
    return this.api.post<AuthSession>('auth/refresh', { refreshToken }, { skipAuth: true });
  }

  logout(refreshToken: string): Observable<void> {
    return this.api.execute('auth/logout', { refreshToken }, { skipAuth: true });
  }

  me(): Observable<ApiUserProfile> {
    return this.api.get<ApiUserProfile>('auth/me');
  }

  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.api.execute('auth/change-password', { currentPassword, newPassword });
  }

  startTwoFactorSetup(): Observable<TwoFactorSetup> {
    return this.api.post<TwoFactorSetup>('auth/two-factor/setup');
  }

  enableTwoFactor(code: string): Observable<TwoFactorEnabled> {
    return this.api.post<TwoFactorEnabled>('auth/two-factor/enable', { code });
  }

  disableTwoFactor(password: string, code: string): Observable<void> {
    return this.api.execute('auth/two-factor/disable', { password, code });
  }

  submitRegistration(request: PublicRegistrationRequest): Observable<RegistrationSubmitted> {
    return this.api.post<RegistrationSubmitted>('auth/registrations', request, { skipAuth: true });
  }

  listRegistrations(
    query: PageQuery & { status?: string } = {}
  ): Observable<PagedResult<RegistrationSummary>> {
    return this.api.paged<RegistrationSummary>('auth/registrations', {
      params: { page: query.page, pageSize: query.pageSize, status: query.status }
    });
  }

  decideRegistration(
    id: string,
    request: RegistrationDecisionRequest
  ): Observable<RegistrationSummary> {
    return this.api.post<RegistrationSummary>(`auth/registrations/${id}/decision`, request);
  }
}
