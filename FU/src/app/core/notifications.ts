import { Injectable, computed, inject, signal } from '@angular/core';
import { SECTION_PERMISSIONS } from './access';
import { AuthStore } from './auth';
import { BillingStore } from './billing';
import { BranchesStore } from './branches';
import { InventoryStore, daysUntil, formatDate, formatMoney } from './inventory';
import { SettingsStore } from './settings';

export type NotificationKind = 'low-stock' | 'expiry' | 'claim' | 'requisition';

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
  'requisition'
];

export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  'low-stock': 'Low stock',
  expiry: 'Expiry',
  claim: 'Claims',
  requisition: 'Requisitions'
};

export const NOTIFICATION_READ_KEY = 'ap-alert-read';

type ReadMap = Record<string, string[]>;

const KIND_ORDER: Record<NotificationKind, number> = {
  expiry: 0,
  'low-stock': 1,
  requisition: 2,
  claim: 3
};

const SEVERITY_ORDER: Record<NotificationSeverity, number> = {
  danger: 0,
  warning: 1,
  info: 2
};

@Injectable({ providedIn: 'root' })
export class NotificationStore {
  private readonly inventory = inject(InventoryStore);
  private readonly billing = inject(BillingStore);
  private readonly branches = inject(BranchesStore);
  private readonly settings = inject(SettingsStore);
  private readonly auth = inject(AuthStore);

  private readonly readMapState = signal<ReadMap>(loadReadMap());
  private readonly viewerId = computed(() => this.auth.currentMember()?.id ?? 'workspace');
  private readonly readIds = computed(
    () => new Set(this.readMapState()[this.viewerId()] ?? [])
  );

  readonly items = computed<AppNotification[]>(() => {
    const prefs = this.settings.notifications();
    const items: AppNotification[] = [];

    if (prefs.lowStock && this.auth.canAny(SECTION_PERMISSIONS.inventory)) {
      this.inventory.reorderRows().forEach(({ medicine, suggestedQty, state }) => {
        items.push({
          id: `low-stock:${medicine.id}`,
          kind: 'low-stock',
          title: `${medicine.brand} ${medicine.strength}`,
          detail:
            state === 'out'
              ? `${medicine.generic} is out of stock — par level ${medicine.reorderMin}.`
              : `${medicine.generic} is below par — ${medicine.onHand} on hand, par ${medicine.reorderMin}.`,
          meta: `Reorder ${suggestedQty} units · ${medicine.supplier}`,
          severity: state === 'out' ? 'danger' : 'warning',
          route: '/inventory/reorder'
        });
      });
    }

    if (prefs.expiry && this.auth.canAny(SECTION_PERMISSIONS.inventory)) {
      this.inventory.batches().forEach((batch) => {
        if (batch.qty <= 0) return;
        const days = daysUntil(batch.expiry);
        if (days > 90) return;

        const medicine = this.inventory.medicineById(batch.medicineId);
        const brand = medicine ? `${medicine.brand} ${medicine.strength}` : 'Unknown medicine';

        items.push({
          id: `expiry:${batch.id}`,
          kind: 'expiry',
          title: `${brand} · ${batch.batchNo}`,
          detail:
            days < 0
              ? `Expired ${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} ago — ${batch.qty} units in ${batch.location}.`
              : `Expires in ${days} ${days === 1 ? 'day' : 'days'} (${formatDate(batch.expiry)}) — ${batch.qty} units in ${batch.location}.`,
          meta: batch.quarantined
            ? 'Quarantined batch'
            : `${medicine?.category ?? 'General'} · ${batch.qty} units`,
          severity: days <= 30 ? 'danger' : 'warning',
          route: '/inventory/batches'
        });
      });
    }

    if (prefs.claims && this.auth.canAny(SECTION_PERMISSIONS.billing)) {
      this.billing.openClaims().forEach((claim) => {
        const payer = this.billing.payerById(claim.payerId)?.name ?? 'Unknown payer';
        items.push({
          id: `claim:${claim.id}`,
          kind: 'claim',
          title: `Claim ${claim.number}`,
          detail: `${payer} · ${this.billing.claimCustomerName(claim)}`,
          meta: `${claim.status} · ${formatMoney(this.billing.claimDue(claim))} claimed`,
          severity: 'warning',
          route: '/billing/claims'
        });
      });
    }

    if (prefs.requisitions && this.auth.canAny(SECTION_PERMISSIONS.branches)) {
      this.branches
        .requisitions()
        .filter((requisition) => requisition.status === 'Pending')
        .forEach((requisition) => {
          items.push({
            id: `requisition:${requisition.id}`,
            kind: 'requisition',
            title: `Requisition ${requisition.id}`,
            detail: `${this.branches.branchName(requisition.branchId)} · ${requisition.urgency} · ${
              requisition.lines.length
            } ${requisition.lines.length === 1 ? 'line' : 'lines'}`,
            meta: `Raised by ${requisition.requestedBy} · ${formatDate(requisition.createdAt)}`,
            severity: requisition.urgency === 'Urgent' ? 'danger' : 'warning',
            route: '/branches/requisitions'
          });
        });
    }

    return items.sort((a, b) => {
      const severity = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
      if (severity !== 0) return severity;
      const kind = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
      if (kind !== 0) return kind;
      return a.title.localeCompare(b.title);
    });
  });

  readonly total = computed(() => this.items().length);

  readonly counts = computed<Record<NotificationKind, number>>(() => {
    const counts: Record<NotificationKind, number> = {
      'low-stock': 0,
      expiry: 0,
      claim: 0,
      requisition: 0
    };
    this.items().forEach((item) => {
      counts[item.kind] += 1;
    });
    return counts;
  });

  readonly unreadCount = computed(
    () => this.items().filter((item) => !this.readIds().has(item.id)).length
  );

  isRead(id: string): boolean {
    return this.readIds().has(id);
  }

  markRead(id: string): void {
    const viewer = this.viewerId();
    const current = this.readMapState()[viewer] ?? [];
    if (current.includes(id)) return;
    this.persistRead({ ...this.readMapState(), [viewer]: [id, ...current].slice(0, 500) });
  }

  markAllRead(): void {
    const viewer = this.viewerId();
    const current = this.readMapState()[viewer] ?? [];
    const merged = [...new Set([...this.items().map((item) => item.id), ...current])];
    this.persistRead({ ...this.readMapState(), [viewer]: merged.slice(0, 500) });
  }

  private persistRead(map: ReadMap): void {
    this.readMapState.set(map);
    try {
      localStorage.setItem(NOTIFICATION_READ_KEY, JSON.stringify(map));
    } catch {
      // Storage can be unavailable (private mode); read state stays in memory.
    }
  }
}

function loadReadMap(): ReadMap {
  try {
    const raw = localStorage.getItem(NOTIFICATION_READ_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const map: ReadMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (Array.isArray(value)) {
        map[key] = value.filter((id): id is string => typeof id === 'string');
      }
    }
    return map;
  } catch {
    return {};
  }
}
