import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api/api-client';
import type { BackupPreviewDto, RestoreResultDto } from './api/generated.models';

@Injectable({ providedIn: 'root' })
export class BackupService {
  private readonly api = inject(ApiClient);

  preview() {
    return this.api.get<BackupPreviewDto>('backup/preview');
  }

  download() {
    return this.api.download('backup/export', 'ffs-backup.json');
  }

  restore(file: File) {
    return this.api.upload<RestoreResultDto>('backup/restore', file);
  }
}
