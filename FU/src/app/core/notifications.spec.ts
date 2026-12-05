import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblem } from './api/api-problem';
import { mockWorkspace } from './testing/mock-workspace';
import { NotificationStore } from './notifications';

describe('NotificationStore', () => {
  it('reloads persisted read state from the server', async () => {
    const { api } = mockWorkspace();
    const item = { id: 'stock-1', kind: 'low-stock', title: 'Low stock', read: false };
    api.get
      .mockReturnValueOnce(of({ items: [item], counts: { lowStock: 1 }, total: 1, unread: 1 }))
      .mockReturnValueOnce(of({ items: [{ ...item, read: true }], counts: { lowStock: 1 }, total: 1, unread: 0 }));
    api.post.mockReturnValue(of({ updated: 1, unread: 0 }));
    const store = TestBed.inject(NotificationStore);
    await store.load();
    expect(store.unreadCount()).toBe(1);
    await store.markRead(item.id);
    expect(api.post).toHaveBeenCalledWith('notifications/read', { ids: [item.id] });
    expect(store.isRead(item.id)).toBe(true);
    expect(store.unreadCount()).toBe(0);
  });
});
