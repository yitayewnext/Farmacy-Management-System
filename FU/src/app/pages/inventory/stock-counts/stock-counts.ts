import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiClient } from '../../../core/api/api-client';
import type { StartStockCountRequest, StockCountDto, SubmitStockCountRequest } from '../../../core/api/generated.models';
import { upsert, workspaceData } from '../../../core/api/workspace-data';
import { InventoryStore, formatDate } from '../../../core/inventory';
import { ButtonComponent } from '../../../shared/components/button/button';

@Component({
  selector: 'app-stock-counts',
  imports: [FormsModule, ButtonComponent],
  templateUrl: './stock-counts.html',
  styles: ['section { display: grid; gap: 1rem; } .row { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; } table { width: 100%; text-align: left; } td, th { padding: .5rem; }']
})
export class StockCountsComponent {
  private readonly api = inject(ApiClient);
  readonly inventory = inject(InventoryStore);
  private readonly state = workspaceData<StockCountDto[]>([]);
  readonly counts = this.state.data;
  readonly busy = this.state.busy;
  readonly loading = this.state.loading;
  readonly error = this.state.error;
  readonly canApprove = computed(() => this.state.user()?.permissions.includes('adjustments.approve'));
  readonly selectedId = signal('');
  readonly selected = computed(() => this.counts().find((count) => count.id === this.selectedId()));
  readonly valid = computed(() => {
    const selected = this.selected();
    const quantities = this.quantities();
    return !!selected && selected.lines.every(({ batchId }) => {
      const quantity = quantities[batchId];
      return quantity !== null && quantity !== undefined && Number.isInteger(quantity) && quantity >= 0;
    });
  });
  readonly formatDate = formatDate;
  readonly quantities = signal<Record<string, number | null>>({});
  batchIds: string[] = [];
  note = '';

  constructor() { void this.load(); }

  load(): Promise<void> {
    return this.state.load(() => this.api.allPages<StockCountDto>('inventory/stock-counts'), 'Could not load stock counts.');
  }

  select(id: string): void {
    this.selectedId.set(id);
    this.quantities.set({});
  }

  setCount(batchId: string, quantity: number | null): void {
    this.quantities.update((current) => ({ ...current, [batchId]: quantity }));
  }

  async start(): Promise<void> {
    const request: StartStockCountRequest = {
      branchId: this.state.user()?.branchId ?? null, batchIds: this.batchIds, note: this.note.trim()
    };
    const count = await this.save('inventory/stock-counts', request);
    if (!count) return;
    this.select(count.id);
    this.batchIds = [];
    this.note = '';
  }

  async submit(): Promise<void> {
    const count = this.selected();
    if (!count || !this.valid()) return;
    const quantities = this.quantities();
    const request: SubmitStockCountRequest = {
      lines: count.lines.map(({ batchId }) => ({ batchId, counted: quantities[batchId]! }))
    };
    await this.save(`inventory/stock-counts/${count.id}/submit`, request);
  }

  async finish(action: 'approve' | 'cancel'): Promise<void> {
    const count = this.selected();
    if (!count) return;
    const result = await this.save(`inventory/stock-counts/${count.id}/${action}`);
    if (result && action === 'approve') await this.inventory.load();
  }

  private save(route: string, body: unknown = null) {
    return this.state.save(this.api.post<StockCountDto>(route, body), 'Could not save the stock count.',
      (item) => this.state.update((items) => upsert(items, item)));
  }
}
