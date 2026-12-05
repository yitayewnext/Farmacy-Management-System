import { Injectable, inject } from '@angular/core';
import { map, of } from 'rxjs';
import { ApiClient } from './api/api-client';
import type { SearchGroupDto } from './api/generated.models';

export type SearchGroupKey =
  | 'patients'
  | 'prescriptions'
  | 'medicines'
  | 'suppliers'
  | 'orders'
  | 'invoices'
  | 'claims'
  | 'accounts'
  | 'transfers'
  | 'requisitions';

export type SearchTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'primary';

export interface SearchResult {
  id: string;
  group: SearchGroupKey;
  title: string;
  subtitle: string;
  meta: string;
  tone: SearchTone;
  url: string;
  queryParams: Record<string, string>;
}

export interface SearchGroup {
  key: SearchGroupKey;
  label: string;
  results: SearchResult[];
}


@Injectable({ providedIn: 'root' })
export class GlobalSearchService {
  private readonly api = inject(ApiClient);

  search(raw: string) {
    const query = raw.trim();
    if (query.length < 2) return of<SearchGroup[]>([]);
    return this.api.get<SearchGroupDto[]>('search', { params: { query } }).pipe(map((groups) =>
      groups.map((group): SearchGroup => ({
        ...group, key: group.key as SearchGroupKey,
        results: group.results.map((result) => ({
          ...result, group: result.group as SearchGroupKey, tone: result.tone as SearchTone
        }))
      }))));
  }
}
