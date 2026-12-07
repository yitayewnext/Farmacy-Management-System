import { Injectable, computed, signal } from '@angular/core';
import { AuthSession } from './auth.models';

export const API_SESSION_KEY = 'ap-api-session';

export interface StoredApiSession extends AuthSession {
  remember: boolean;
}

function isSession(value: Partial<StoredApiSession>): value is StoredApiSession {
  return Boolean(
    value.accessToken &&
      value.refreshToken &&
      value.accessTokenExpiresAt &&
      value.user &&
      typeof value.remember === 'boolean'
  );
}

function readStoredSession(): StoredApiSession | null {
  if (typeof localStorage === 'undefined') return null;

  const raw = localStorage.getItem(API_SESSION_KEY) ?? sessionStorage.getItem(API_SESSION_KEY);
  if (!raw) return null;

  try {
    const value = JSON.parse(raw) as Partial<StoredApiSession>;
    if (!isSession(value)) {
      clearStorage();
      return null;
    }
    return value;
  } catch {
    clearStorage();
    return null;
  }
}

function clearStorage(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(API_SESSION_KEY);
  sessionStorage.removeItem(API_SESSION_KEY);
}

@Injectable({ providedIn: 'root' })
export class ApiSessionStore {
  private readonly state = signal<StoredApiSession | null>(readStoredSession());
  private authenticationVersion = 0;

  readonly session = this.state.asReadonly();
  readonly user = computed(() => this.state()?.user ?? null);
  readonly accessToken = computed(() => this.state()?.accessToken ?? null);
  readonly refreshTokenValue = computed(() => this.state()?.refreshToken ?? null);
  readonly remember = computed(() => this.state()?.remember ?? false);
  readonly isAuthenticated = computed(() => {
    const session = this.state();
    return session !== null && Date.parse(session.accessTokenExpiresAt) > Date.now();
  });

  get version(): number {
    return this.authenticationVersion;
  }

  save(session: AuthSession, remember: boolean): void {
    this.authenticationVersion++;
    this.persist(session, remember);
  }

  update(session: AuthSession): void {
    this.persist(session, this.state()?.remember ?? false);
  }

  clear(): void {
    this.authenticationVersion++;
    clearStorage();
    this.state.set(null);
  }

  private persist(session: AuthSession, remember: boolean): void {
    const stored: StoredApiSession = { ...session, remember };
    this.write(stored);
    this.state.set(stored);
  }

  private write(session: StoredApiSession): void {
    if (typeof localStorage === 'undefined') return;

    clearStorage();
    const raw = JSON.stringify(session);
    try {
      (session.remember ? localStorage : sessionStorage).setItem(API_SESSION_KEY, raw);
    } catch {
      // Storage can be full or blocked; the in-memory session still works for this tab.
    }
  }
}
