import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { ApiClient } from './api/api-client';
import { ApiProblem } from './api/api-problem';
import type {
  RegistrationDecisionRequest,
  RegistrationSummary
} from './api/auth.models';

/** Backend role codes, matching `SystemRoles` on the server. */
export const ROLE_OPTIONS = [
  { code: 'ChiefPharmacist', label: 'Chief Pharmacist' },
  { code: 'DispensingPharmacist', label: 'Dispensing Pharmacist / Cashier' },
  { code: 'StoreManager', label: 'Store Manager' },
  { code: 'SuperAdmin', label: 'Super Admin' }
] as const;

export type RoleCode = (typeof ROLE_OPTIONS)[number]['code'];

export interface BranchOption {
  id: string;
  code: string;
  name: string;
  state: string;
}

export type RegistrationStatus = 'all' | 'Pending' | 'Approved' | 'Rejected';

export type DecisionResult =
  | { ok: true; registration: RegistrationSummary }
  | { ok: false; message: string };

const NETWORK_MESSAGE = 'We could not reach the server. Check your connection and try again.';

@Injectable({ providedIn: 'root' })
export class RegistrationStore {
  private readonly api = inject(ApiClient);

  readonly registrations = signal<RegistrationSummary[]>([]);
  readonly branches = signal<BranchOption[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly error = signal<string | null>(null);

  readonly pending = computed(() =>
    this.registrations().filter((item) => item.status === 'Pending')
  );

  readonly pendingCount = computed(() => this.pending().length);

  /** Branches eligible for assignment; archived ones are hidden. */
  readonly assignableBranches = computed(() =>
    this.branches().filter((branch) => branch.state.toLowerCase() !== 'archived')
  );

  load(force = false): void {
    if (this.loading()) return;
    if (this.loaded() && !force) return;

    this.loading.set(true);
    this.error.set(null);

    this.api
      .paged<RegistrationSummary>('auth/registrations', {
        params: { page: 1, pageSize: 200 }
      })
      .subscribe({
        next: (result) => {
          this.registrations.set(this.sortNewestFirst(result.items));
          this.loading.set(false);
          this.loaded.set(true);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(messageFor(error));
        }
      });
  }

  loadBranches(): void {
    if (this.branches().length > 0) return;

    this.api.get<RawBranch[]>('branches', { params: { includeArchived: false } }).subscribe({
      next: (branches) =>
        this.branches.set(
          branches.map((branch) => ({
            id: branch.id,
            code: branch.code,
            name: branch.name,
            state: branch.state
          }))
        ),
      // A failed branch lookup must not block the review list; the reviewer sees
      // an empty picker instead and the API rejects a missing branch anyway.
      error: () => this.branches.set([])
    });
  }

  decide(
    id: string,
    request: RegistrationDecisionRequest
  ): Observable<DecisionResult> {
    return this.api
      .post<RegistrationSummary>(`auth/registrations/${id}/decision`, request)
      .pipe(
        tap((updated) => {
          this.registrations.update((items) =>
            this.sortNewestFirst(
              items.map((item) => (item.id === updated.id ? updated : item))
            )
          );
        }),
        map((updated) => ({ ok: true as const, registration: updated })),
        catchError((error: unknown) =>
          of({ ok: false as const, message: messageFor(error) })
        )
      );
  }

  private sortNewestFirst(items: RegistrationSummary[]): RegistrationSummary[] {
    return [...items].sort((a, b) => {
      const left = a.createdAt ? Date.parse(a.createdAt) : 0;
      const right = b.createdAt ? Date.parse(b.createdAt) : 0;
      return right - left;
    });
  }
}

interface RawBranch {
  id: string;
  code: string;
  name: string;
  state: string;
}

function messageFor(error: unknown): string {
  return error instanceof ApiProblem ? error.text() : NETWORK_MESSAGE;
}

/** Two-letter monogram used by the review drawer avatar. */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter((part) => part.length > 0)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}
