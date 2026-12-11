import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { ApiClient } from './api/api-client';
import { ApiProblem } from './api/api-problem';
import { ApiSessionStore } from './api/api-session';
import type { BranchDto, BranchRequest, SetBranchStateRequest } from './api/generated.models';
import type { Branch, BranchActionResult, BranchDraft, BranchKind, BranchState } from './branches';

export interface BranchLocation extends Branch {
  stockUnits: number;
  stockValue: number;
  staffCount: number;
}

export type BranchLocationDraft = BranchDraft & { kind: BranchKind };

@Injectable({ providedIn: 'root' })
export class BranchDirectoryStore {
  private readonly api = inject(ApiClient);
  private readonly session = inject(ApiSessionStore);
  private readonly state = signal<{ userId: string; locations: BranchLocation[] } | null>(null);

  readonly locations = computed(() => {
    const state = this.state();
    return state?.userId === this.session.user()?.id ? state?.locations ?? [] : [];
  });
  readonly loading = signal(false);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly branches = computed(() => this.locations().filter((item) => item.kind === 'branch'));
  readonly activeCount = computed(() => this.branches().filter((item) => item.state === 'active').length);
  readonly openingSoonCount = computed(() => this.branches().filter((item) => item.state === 'opening-soon').length);
  readonly networkValue = computed(() => this.locations().reduce((total, item) => total + item.stockValue, 0));
  readonly branchValue = computed(() => this.branches().reduce((total, item) => total + item.stockValue, 0));

  async load(): Promise<void> {
    const userId = this.session.user()?.id;
    if (!userId || this.loading() || this.busy()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const records = await firstValueFrom(this.api.get<BranchDto[]>('branches'));
      if (this.session.user()?.id === userId) {
        this.state.set({ userId, locations: records.map(mapLocation) });
      }
    } catch (error) {
      this.error.set(branchError(error, 'Could not load locations.'));
    } finally {
      this.loading.set(false);
    }
  }

  addBranch(draft: BranchLocationDraft): Promise<BranchActionResult> {
    return this.save(this.api.post<BranchDto>('branches', requestFrom(draft)), 'created');
  }

  updateBranch(id: string, draft: BranchLocationDraft): Promise<BranchActionResult> {
    return this.save(this.api.put<BranchDto>(`branches/${id}`, requestFrom(draft)), 'updated');
  }

  setBranchState(id: string, state: BranchState): Promise<BranchActionResult> {
    const request: SetBranchStateRequest = { state };
    return this.save(this.api.post<BranchDto>(`branches/${id}/state`, request), state === 'paused' ? 'paused' : 'opened');
  }

  async archiveBranch(id: string): Promise<BranchActionResult> {
    const result = await this.save(this.api.post<BranchDto>(`branches/${id}/archive`), 'archived');
    if (result.ok) {
      const userId = this.session.user()?.id;
      if (userId) this.state.set({ userId, locations: this.locations().filter((item) => item.id !== id) });
    }
    return result;
  }

  private async save(request: Observable<BranchDto>, action: string): Promise<BranchActionResult> {
    const userId = this.session.user()?.id;
    if (!userId || this.busy() || this.loading()) {
      return { ok: false, message: 'Wait for the current request to finish.' };
    }
    this.busy.set(true);
    try {
      const branch = mapLocation(await firstValueFrom(request));
      if (this.session.user()?.id !== userId) {
        return { ok: false, message: 'Your session changed. Reload the branch directory.' };
      }
      const locations = this.locations();
      this.state.set({
        userId,
        locations: locations.some((item) => item.id === branch.id)
          ? locations.map((item) => item.id === branch.id ? branch : item)
          : [...locations, branch]
      });
      return { ok: true, branchId: branch.id, message: `${branch.name} ${action}.` };
    } catch (error) {
      return { ok: false, message: branchError(error, 'Could not save the location.') };
    } finally {
      this.busy.set(false);
    }
  }
}

function requestFrom(draft: BranchLocationDraft): BranchRequest {
  return {
    name: draft.name.trim(), code: draft.code.trim(), kind: draft.kind, state: draft.state,
    city: draft.city.trim(), managerName: draft.manager.trim(), phone: draft.phone.trim(),
    address: draft.address.trim(), hours: draft.hours.trim(), licenceNo: draft.licenceNo.trim(),
    licenceExpiry: draft.licenceExpiry || null
  };
}

function mapLocation(dto: BranchDto): BranchLocation {
  const { kind, state, managerName, licenceExpiry, openedOn, ...location } = dto;
  if ((kind !== 'branch' && kind !== 'warehouse')
    || (state !== 'active' && state !== 'paused' && state !== 'opening-soon')) {
    throw new Error('Unrecognized location kind or state.');
  }
  return { ...location, kind, state, manager: managerName, licenceExpiry: licenceExpiry ?? '', openedOn: openedOn ?? '' };
}

function branchError(error: unknown, fallback: string): string {
  return error instanceof ApiProblem ? error.errors[0]?.message ?? error.message : fallback;
}
