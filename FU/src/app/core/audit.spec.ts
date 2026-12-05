import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblem } from './api/api-problem';
import { mockWorkspace } from './testing/mock-workspace';
import { AuditStore } from './audit';

describe('AuditStore', () => {
  it('shows audited server events and delegates export with the selected filters', async () => {
    const { api } = mockWorkspace();
    api.allPages.mockReturnValue(of([{ id: 'audit', at: '2026-12-05T08:00:00Z', severity: 'critical', actor: 'Pharmacist' }]));
    const store = TestBed.inject(AuditStore);
    await store.load();
    expect(api.allPages).toHaveBeenCalledWith('audit');
    expect(store.criticalCount()).toBe(1);
    expect(store.entries()[0].actor).toBe('Pharmacist');
    await store.export({ category: 'controlled' });
    expect(api.download).toHaveBeenCalledWith('audit/export', 'audit-trail.csv', { params: { category: 'controlled' } });
  });
});
