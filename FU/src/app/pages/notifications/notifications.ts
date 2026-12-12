import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideBell,
  LucideCalendarClock,
  LucideClipboardList,
  LucideFileScan,
  LucidePackageSearch,
  LucideTruck,
  LucideChartColumn,
  LucideIdCard,
  LucideServerCrash
} from '@lucide/angular';
import { BadgeComponent } from '../../shared/components/badge/badge';
import { ButtonComponent } from '../../shared/components/button/button';
import {
  NOTIFICATION_KINDS,
  NOTIFICATION_KIND_LABELS,
  NotificationKind,
  NotificationStore
} from '../../core/notifications';

type InboxFilter = 'all' | 'unread' | NotificationKind;

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [
    RouterLink,
    BadgeComponent,
    ButtonComponent,
    LucideBell,
    LucideCalendarClock,
    LucideClipboardList,
    LucideFileScan,
    LucidePackageSearch,
    LucideTruck,
    LucideChartColumn,
    LucideIdCard,
    LucideServerCrash
  ],
  templateUrl: './notifications.html',
  styleUrl: './notifications.scss'
})
export class NotificationsComponent {
  readonly store = inject(NotificationStore);

  readonly kinds = NOTIFICATION_KINDS;
  readonly labels = NOTIFICATION_KIND_LABELS;

  readonly filter = signal<InboxFilter>('all');

  readonly rows = computed(() => {
    const filter = this.filter();
    const items = this.store.items();
    if (filter === 'all') return items;
    if (filter === 'unread') return items.filter((item) => !this.store.isRead(item.id));
    return items.filter((item) => item.kind === filter);
  });

  readonly emptyTitle = computed(() =>
    this.filter() === 'all' ? 'No alerts right now' : 'Nothing matches this filter'
  );

  readonly emptyHint = computed(() =>
    this.filter() === 'all'
      ? 'Alerts enabled in notification settings will appear here.'
      : 'Try another category or mark alerts as read.'
  );

  constructor() { void this.store.load(); }

  setFilter(filter: InboxFilter): void {
    this.filter.set(filter);
  }

  count(filter: InboxFilter): number {
    if (filter === 'all') return this.store.total();
    if (filter === 'unread') return this.store.unreadCount();
    return this.store.counts()[filter];
  }

  markAllRead(): void {
    this.store.markAllRead();
  }
}
