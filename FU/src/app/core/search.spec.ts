import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblem } from './api/api-problem';
import { mockWorkspace } from './testing/mock-workspace';
import { GlobalSearchService } from './search';
import { firstValueFrom } from 'rxjs';

describe('GlobalSearchService', () => {
  it('queries the API and preserves scoped navigation', async () => {
    const { api } = mockWorkspace();
    const result = { group: 'patients', id: 'patient', title: 'Patient', url: '/dispensing/patients', queryParams: { patient: 'patient' } };
    api.get.mockReturnValue(of([{ key: 'patients', label: 'Patients', results: [result] }]));
    const search = TestBed.inject(GlobalSearchService);
    expect(await firstValueFrom(search.search('  Patient '))).toEqual([{ key: 'patients', label: 'Patients', results: [result] }]);
    expect(api.get).toHaveBeenCalledWith('search', { params: { query: 'Patient' } });
  });

  it('does not search single characters', async () => {
    const { api } = mockWorkspace();
    expect(await firstValueFrom(TestBed.inject(GlobalSearchService).search('a'))).toEqual([]);
    expect(api.get).not.toHaveBeenCalled();
  });
});
