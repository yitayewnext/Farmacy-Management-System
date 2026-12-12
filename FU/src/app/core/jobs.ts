import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api/api-client';
import type { JobBoardDto, JobDto } from './api/generated.models';

@Injectable({ providedIn: 'root' })
export class JobsService {
  private readonly api = inject(ApiClient);

  board() {
    return this.api.get<JobBoardDto>('jobs');
  }

  run(name: string) {
    return this.api.post<JobDto>(`jobs/${encodeURIComponent(name)}/run`);
  }
}
