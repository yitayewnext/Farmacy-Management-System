import { Injectable, computed, inject } from '@angular/core';
import { map } from 'rxjs';
import { ApiClient } from './api/api-client';
import type { ApiParams } from './api/api.models';
import type { AuditEntryDto } from './api/generated.models';
import { workspaceData } from './api/workspace-data';

export type AuditCategory =
  | 'clinical'
  | 'controlled'
  | 'pricing'
  | 'write-off'
  | 'access'
  | 'settings'
  | 'staff'
  | 'finance'
  | 'facility';

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  role: string;
  action: string;
  entity: string;
  detail: string;
  category: AuditCategory;
  severity: AuditSeverity;
  reference: string;
}

export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  clinical: 'Clinical',
  controlled: 'Controlled',
  pricing: 'Pricing',
  'write-off': 'Write-off',
  access: 'Access',
  settings: 'Settings',
  staff: 'Staff',
  finance: 'Finance',
  facility: 'Facility'
};


@Injectable({ providedIn: 'root' })
export class AuditStore {
  private readonly api = inject(ApiClient);
  private readonly state = workspaceData<AuditEntry[]>([]);
  readonly entries = this.state.data;
  readonly loading = this.state.loading;
  readonly error = this.state.error;
  readonly total = computed(() => this.entries().length);
  readonly criticalCount = computed(() => this.entries().filter((entry) => entry.severity === 'critical').length);
  readonly lastEntryAt = computed(() => this.entries()[0]?.at ?? null);

  load(): Promise<void> {
    if (!this.state.user()?.permissions.includes('audit.export')) return Promise.resolve();
    return this.state.load(() => this.api.allPages<AuditEntryDto>('audit').pipe(
      map((items) => items.map((item): AuditEntry => ({
        ...item, category: item.category as AuditCategory, severity: item.severity as AuditSeverity
      })))
    ), 'Could not load the audit trail.');
  }

  async export(params: ApiParams): Promise<void> {
    await this.state.save(this.api.download('audit/export', 'audit-trail.csv', { params }), 'Could not export the audit trail.');
  }
}
