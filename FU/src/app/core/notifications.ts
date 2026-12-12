import { Injectable, computed, inject } from '@angular/core';
import { ApiClient } from './api/api-client';
import type { NotificationActionResult, NotificationInboxDto } from './api/generated.models';
import { workspaceData } from './api/workspace-data';

export type NotificationKind =
  | 'low-stock' | 'expiry' | 'claim' | 'requisition' | 'transfer' | 'summary' | 'licence' | 'system';

export type NotificationSeverity = 'danger' | 'warning' | 'info';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  detail: string;
  meta: string;
  severity: NotificationSeverity;
  route: string;
}

export const NOTIFICATION_KINDS: NotificationKind[] = [
  'low-stock',
  'expiry',
  'claim',
  'requisition',
  'transfer',
  'summary',
  'licence',
  'system'
];

export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  'low-stock': 'Low stock',
  expiry: 'Expiry',
  claim: 'Claims',
  requisition: 'Requisitions',
  transfer: 'Transfers',
  summary: 'Summaries',
  licence: 'Licences',
  system: 'System'
};


@Injectable({ providedIn: 'root' })
export class NotificationStore {
  private readonly api = inject(ApiClient);
  private readonly state = workspaceData<NotificationInboxDto>({
    items: [],
    counts: { lowStock: 0, expiry: 0, claim: 0, requisition: 0, transfer: 0, summary: 0, licence: 0, system: 0 },
    total: 0,
    unread: 0
  });

  readonly loading = this.state.loading;
  readonly busy = this.state.busy;
  readonly error = this.state.error;
  readonly items = computed<AppNotification[]>(() => this.state.data().items.map((item) => ({
    ...item, kind: item.kind as NotificationKind, severity: item.severity as NotificationSeverity
  })));
  readonly total = computed(() => this.state.data().total);
  readonly unreadCount = computed(() => this.state.data().unread);
  readonly counts = computed<Record<NotificationKind, number>>(() => {
    const { lowStock, expiry, claim, requisition, transfer, summary, licence, system } = this.state.data().counts;
    return {
      'low-stock': lowStock, expiry, claim, requisition, transfer: transfer ?? 0, summary: summary ?? 0,
      licence: licence ?? 0, system: system ?? 0
    };
  });

  load(): Promise<void> {
    return this.state.load(() => this.api.get<NotificationInboxDto>('notifications'), 'Could not load notifications.');
  }

  async refresh(): Promise<void> {
    if (this.loading()) await this.load();
    await this.load();
  }

  isRead(id: string): boolean {
    return this.state.data().items.find((item) => item.id === id)?.read ?? false;
  }

  async markRead(id: string): Promise<void> {
    if (this.isRead(id)) return;
    await this.state.save(this.api.post<NotificationActionResult>('notifications/read', { ids: [id] }),
      'Could not mark the alert as read.', () => this.load());
  }

  async markUnread(id: string): Promise<void> {
    if (!this.isRead(id)) return;
    await this.state.save(this.api.delete<NotificationActionResult>(`notifications/read/${encodeURIComponent(id)}`),
      'Could not mark the alert as unread.', () => this.load());
  }

  async markAllRead(): Promise<void> {
    await this.state.save(this.api.post<NotificationActionResult>('notifications/read-all'),
      'Could not mark alerts as read.', () => this.load());
  }
}
