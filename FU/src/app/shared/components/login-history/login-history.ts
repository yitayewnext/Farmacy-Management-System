import { Component, effect, inject, input, signal } from '@angular/core';
import { ApiClient } from '../../../core/api/api-client';
import type { LoginEventDto } from '../../../core/api/generated.models';
import { formatStamp } from '../../../core/inventory';
import { BadgeComponent } from '../badge/badge';

const SHOWN = 10;

/** Turns a user-agent string into words such as "Chrome on Windows". */
export function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const browser = /Edg\//.test(userAgent) ? 'Edge'
    : /Firefox\//.test(userAgent) ? 'Firefox'
    : /Chrome\//.test(userAgent) ? 'Chrome'
    : /Safari\//.test(userAgent) ? 'Safari'
    : 'Unknown browser';
  const system = /Android/.test(userAgent) ? 'Android'
    : /iPhone|iPad/.test(userAgent) ? 'iOS'
    : /Windows/.test(userAgent) ? 'Windows'
    : /Mac OS/.test(userAgent) ? 'macOS'
    : /Linux/.test(userAgent) ? 'Linux'
    : '';
  return system ? `${browser} on ${system}` : browser;
}

/** The latest sign-in attempts returned by `path`, for one account. */
@Component({
  selector: 'app-login-history',
  imports: [BadgeComponent],
  template: `
    @if (error()) {
      <p role="alert">Sign-in history could not be loaded.</p>
    } @else if (events(); as items) {
      <ul>
        @for (event of items; track event.id) {
          <li>
            <span>
              <strong>{{ formatStamp(event.occurredAt) }}</strong>
              <small>{{ deviceLabel(event.userAgent) }} · {{ event.ipAddress ?? 'address not recorded' }}</small>
            </span>
            <app-badge size="sm" [variant]="event.succeeded ? 'success' : 'danger'">
              {{ event.succeeded ? 'Signed in' : event.failureReason }}
            </app-badge>
          </li>
        } @empty {
          <li>No sign-ins recorded.</li>
        }
      </ul>
    } @else {
      <p role="status">Loading sign-in history…</p>
    }
  `,
  styles: `
    ul { margin: 0; padding: 0; list-style: none; }
    li {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 8px 0; border-bottom: 1px solid #f1e9db; font-size: 12.5px;
    }
    small { display: block; color: var(--text-secondary); font-size: 11px; }
  `
})
export class LoginHistoryComponent {
  private readonly api = inject(ApiClient);
  readonly path = input.required<string>();
  readonly events = signal<LoginEventDto[] | null>(null);
  readonly error = signal(false);
  readonly formatStamp = formatStamp;
  readonly deviceLabel = deviceLabel;

  constructor() {
    effect((onCleanup) => {
      const path = this.path();
      this.events.set(null);
      this.error.set(false);
      const request = this.api.paged<LoginEventDto>(path, { params: { page: 1, pageSize: SHOWN } }).subscribe({
        next: (page) => this.events.set(page.items),
        error: () => this.error.set(true)
      });
      onCleanup(() => request.unsubscribe());
    });
  }
}
