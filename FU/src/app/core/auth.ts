import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, switchMap, tap } from 'rxjs';
import { ApiProblem } from './api/api-problem';
import { ApiSessionStore } from './api/api-session';
import { AuthApi } from './api/auth-api';
import type {
  ApiUserProfile,
  AuthSession,
  BootstrapRequest,
  PublicRegistrationRequest,
  RegistrationSubmitted
} from './api/auth.models';
import type { Permission, StaffRole } from './staff';
import { STAFF_ROLES, isPermission } from './staff';

export type LoginResult =
  | { ok: true }
  | { ok: false; message: string; twoFactor?: boolean };

export type ActionResult = { ok: true } | { ok: false; message: string };

export interface TwoFactorSetup {
  secret: string;
  otpAuthUri: string;
}

export type TwoFactorSetupResult =
  | { ok: true; recoveryCodes: string[] }
  | { ok: false; message: string };

export interface SignedInUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole | null;
  roleName: string;
  branchName: string | null;
  initials: string;
}

const NETWORK_MESSAGE = 'We could not reach the server. Check your connection and try again.';

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly api = inject(AuthApi);
  private readonly sessionStore = inject(ApiSessionStore);
  private readonly challenge = signal<{ token: string; remember: boolean } | null>(null);

  readonly session = this.sessionStore.session;
  readonly user = this.sessionStore.user;

  readonly currentMember = computed<SignedInUser | null>(() => {
    const user = this.user();
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: roleFor(user),
      roleName: user.roleName,
      branchName: user.branchName,
      initials: user.initials
    };
  });

  readonly role = computed<StaffRole | null>(() => this.currentMember()?.role ?? null);

  readonly permissions = computed<Permission[]>(() =>
    (this.user()?.permissions ?? []).filter(isPermission)
  );

  readonly twoFactorEnabled = computed(() => this.user()?.twoFactorEnabled ?? false);

  isAuthenticated(): boolean {
    return this.currentMember() !== null;
  }

  /**
   * True when a session is present, even if the access token has lapsed. The
   * API interceptor silently refreshes on 401, so a lapsed token must not bounce
   * the user straight back to the login screen.
   */
  hasSession(): boolean {
    return this.sessionStore.session() !== null;
  }

  /** Drops a stored session that is no longer usable. */
  ensureValid(): boolean {
    return this.hasSession();
  }

  login(email: string, password: string, remember: boolean): Observable<LoginResult> {
    return this.api.login({ email: email.trim(), password, rememberMe: remember }).pipe(
      map((result) => {
        if (result.requiresTwoFactor && result.challengeToken) {
          this.challenge.set({ token: result.challengeToken, remember });
          return {
            ok: false as const,
            message: 'Enter the 6-digit code from your authenticator app.',
            twoFactor: true
          };
        }
        if (!result.session) {
          return { ok: false as const, message: 'We could not complete sign-in. Try again.' };
        }
        this.acceptSession(result.session, remember);
        return { ok: true as const };
      }),
      catchError((error: unknown) => of(this.failure(error)))
    );
  }

  verifyTwoFactor(code: string): Observable<LoginResult> {
    const pending = this.challenge();
    if (!pending) {
      return of({ ok: false, message: 'Sign in with your password again to continue.' });
    }

    return this.api.verifyTwoFactor({ challengeToken: pending.token, code }).pipe(
      map((session) => {
        this.challenge.set(null);
        this.acceptSession(session, pending.remember);
        return { ok: true as const };
      }),
      catchError((error: unknown) => of(this.failure(error)))
    );
  }

  /** Creates the very first Super Admin and signs them straight in. */
  bootstrap(request: BootstrapRequest): Observable<LoginResult> {
    return this.api.bootstrap(request).pipe(
      map((session) => {
        this.acceptSession(session, false);
        return { ok: true as const };
      }),
      catchError((error: unknown) => of(this.failure(error)))
    );
  }

  /** Resolves whether this workspace still needs its first administrator. */
  bootstrapStatus(): Observable<{ ok: true; initialized: boolean } | { ok: false }> {
    return this.api.bootstrapStatus().pipe(
      map((status) => ({ ok: true as const, initialized: status.isInitialized })),
      catchError(() => of({ ok: false as const }))
    );
  }

  /** Files an access request; an administrator must approve it before sign-in works. */
  submitRegistration(
    request: PublicRegistrationRequest
  ): Observable<RegistrationSubmitted> {
    return this.api.submitRegistration(request);
  }

  cancelTwoFactor(): void {
    this.challenge.set(null);
  }

  refreshProfile(): Observable<ApiUserProfile> {
    return this.api.me().pipe(
      tap((user) => {
        const session = this.sessionStore.session();
        if (session) this.sessionStore.update({ ...session, user });
      })
    );
  }

  startTwoFactorSetup(): Observable<TwoFactorSetup> {
    return this.api
      .startTwoFactorSetup()
      .pipe(map((setup) => ({ secret: setup.secret, otpAuthUri: setup.otpAuthUri })));
  }

  enableTwoFactor(code: string): Observable<TwoFactorSetupResult> {
    return this.api.enableTwoFactor(code).pipe(
      switchMap((result) =>
        this.refreshProfile().pipe(
          map(() => ({ ok: true as const, recoveryCodes: result.recoveryCodes }))
        )
      ),
      catchError((error: unknown) => of({ ok: false as const, message: this.messageFor(error) }))
    );
  }

  disableTwoFactor(password: string, code: string): Observable<ActionResult> {
    return this.api.disableTwoFactor(password, code).pipe(
      switchMap(() => this.refreshProfile().pipe(map(() => ({ ok: true as const })))),
      catchError((error: unknown) => of({ ok: false as const, message: this.messageFor(error) }))
    );
  }

  changePassword(currentPassword: string, newPassword: string): Observable<ActionResult> {
    return this.api.changePassword(currentPassword, newPassword).pipe(
      map(() => ({ ok: true as const })),
      catchError((error: unknown) => of({ ok: false as const, message: this.messageFor(error) }))
    );
  }

  logout(): void {
    const refreshToken = this.sessionStore.refreshTokenValue();
    this.challenge.set(null);
    this.sessionStore.clear();
    if (!refreshToken) return;
    this.api.logout(refreshToken).subscribe({ error: () => undefined });
  }

  has(permission: Permission): boolean {
    return this.permissions().includes(permission);
  }

  canAny(permissions: readonly Permission[]): boolean {
    if (permissions.length === 0) return true;
    return permissions.some((permission) => this.has(permission));
  }

  private acceptSession(session: AuthSession, remember: boolean): void {
    this.sessionStore.save(session, remember);
  }

  private failure(error: unknown): LoginResult {
    return { ok: false, message: this.messageFor(error) };
  }

  private messageFor(error: unknown): string {
    return error instanceof ApiProblem ? error.text() : NETWORK_MESSAGE;
  }
}

export function formatSecret(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(' ') ?? secret;
}

const ROLE_BY_CODE: Record<string, StaffRole> = {
  SuperAdmin: 'Super Admin',
  ChiefPharmacist: 'Chief Pharmacist',
  DispensingPharmacist: 'Dispensing Pharmacist / Cashier',
  StoreManager: 'Store Manager'
};

function roleFor(user: ApiUserProfile): StaffRole | null {
  return ROLE_BY_CODE[user.roleCode] ?? roleFromName(user.roleName);
}

function roleFromName(name: string): StaffRole | null {
  return (STAFF_ROLES as readonly string[]).includes(name) ? (name as StaffRole) : null;
}
