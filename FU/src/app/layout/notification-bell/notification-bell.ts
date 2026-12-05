import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideBell } from '@lucide/angular';
import { NotificationStore } from '../../core/notifications';

@Component({
  selector: 'app-notification-bell',
  standalone: true,
  imports: [RouterLink, LucideBell],
  templateUrl: './notification-bell.html',
  styleUrl: './notification-bell.scss'
})
export class NotificationBellComponent {
  private readonly inbox = inject(NotificationStore);

  constructor() { void this.inbox.load(); }

  readonly unreadCount = this.inbox.unreadCount;
  readonly unreadLabel = computed(() => {
    const count = this.unreadCount();
    return count > 99 ? '99+' : String(count);
  });
}
