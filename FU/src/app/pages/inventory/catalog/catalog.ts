import { focusRecord } from '../../../core/focus-record';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideDownload,
  LucidePill,
  LucideScanBarcode,
  LucideSearch
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { downloadCsv } from '../../../core/csv';
import {
  Batch,
  DOSAGE_FORMS,
  InventoryStore,
  Medicine,
  MedicineDraft,
  THERAPEUTIC_CLASSES,
  StockState,
  daysUntil,
  expiryState,
  formatDate,
  expiryHint,
  formatMoney,
  formatPrice,
  stockState
} from '../../../core/inventory';

type StatusFilter = 'all' | StockState;

@Component({
  selector: 'app-inventory-catalog',
  standalone: true,
  imports: [
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    FormsModule,
    LucideSearch,
    LucideScanBarcode,
    LucideDownload,
    LucidePill
  ],
  templateUrl: './catalog.html',
  styleUrl: './catalog.scss'
})
export class InventoryCatalogComponent {
  readonly query = signal('');
  readonly category = signal('all');
  readonly schedule = signal('all');
  readonly status = signal<StatusFilter>('all');
  readonly selected = signal<Medicine | null>(null);
  readonly editingPrice = signal(false);
  readonly priceDraft = signal('');
  readonly priceError = signal('');
  readonly priceNotice = signal('');
  readonly editing = signal(false);
  readonly editError = signal('');
  readonly confirmArchive = signal(false);
  readonly showArchived = signal(false);
  readonly listNotice = signal('');
  editDraft: MedicineDraft | null = null;
  readonly forms = DOSAGE_FORMS;
  readonly classes = THERAPEUTIC_CLASSES;

  readonly formatDate = formatDate;
  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;
  readonly expiryHint = expiryHint;
  readonly stockOf = stockState;
  readonly daysUntil = daysUntil;

  constructor(
    public store: InventoryStore,
    private router: Router,
    private readonly route: ActivatedRoute
  ) {
    focusRecord(this.route, 'medicine', this.store.medicines, (record) => this.openDetail(record));
  }

  get detailSubtitle(): string {
    const medicine = this.selected();
    return medicine ? `${medicine.generic} · ${medicine.strength} ${medicine.form}` : '';
  }

  readonly categories = computed(() =>
    [...new Set(this.store.medicines().map((medicine) => medicine.category))].sort()
  );

  readonly rows = computed(() => {
    const query = this.query().trim().toLowerCase();
    const category = this.category();
    const schedule = this.schedule();
    const status = this.status();

    return this.store.medicines().filter((medicine) => {
      if (category !== 'all' && medicine.category !== category) return false;
      if (schedule !== 'all' && medicine.schedule !== schedule) return false;
      if (status !== 'all' && stockState(medicine) !== status) return false;

      if (!query) return true;
      return [medicine.generic, medicine.brand, medicine.sku, medicine.barcode, medicine.strength]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  });

  readonly activeFilterCount = computed(
    () =>
      [this.category(), this.schedule(), this.status()].filter((value) => value !== 'all').length
  );

  setQuery(value: string): void {
    this.query.set(value);
  }

  setCategory(value: string): void {
    this.category.set(value);
  }

  setSchedule(value: string): void {
    this.schedule.set(value);
  }

  setStatus(value: string): void {
    this.status.set(value as StatusFilter);
  }

  clearFilters(): void {
    this.category.set('all');
    this.schedule.set('all');
    this.status.set('all');
    this.query.set('');
  }

  openDetail(medicine: Medicine): void {
    this.selected.set(medicine);
    this.editingPrice.set(false);
    this.priceError.set('');
    this.priceNotice.set('');
  }

  closeDetail(): void {
    this.selected.set(null);
    this.editingPrice.set(false);
    this.editing.set(false);
    this.confirmArchive.set(false);
  }

  startEdit(): void {
    const medicine = this.selected();
    if (!medicine) return;
    this.editDraft = { ...medicine, costPrice: medicine.costPrice };
    this.editError.set('');
    this.priceNotice.set('');
    this.editingPrice.set(false);
    this.confirmArchive.set(false);
    this.editing.set(true);
  }

  cancelEdit(): void {
    this.editing.set(false);
    this.editDraft = null;
    this.editError.set('');
  }

  async saveEdit(): Promise<void> {
    const medicine = this.selected();
    const draft = this.editDraft;
    if (!medicine || !draft) return;
    if (!draft.generic.trim() || !draft.brand.trim() || !draft.strength.trim() || !draft.sku.trim()) {
      this.editError.set('Generic name, brand, strength and SKU are required.');
      return;
    }
    if (draft.reorderMin < 0 || draft.reorderMax < draft.reorderMin) {
      this.editError.set('The reorder maximum must be at least the minimum.');
      return;
    }
    if (!(draft.unitPrice > 0) || (draft.costPrice ?? 0) < 0) {
      this.editError.set('Enter a unit price above zero and a cost that is not negative.');
      return;
    }

    const updated = await this.store.updateMedicine(medicine.id, draft);
    if (!updated) {
      this.editError.set(this.store.error() || 'The medicine could not be updated.');
      return;
    }
    this.selected.set(updated);
    this.cancelEdit();
    this.priceNotice.set('Medicine details saved. Audit entry recorded.');
  }

  async archiveSelected(): Promise<void> {
    const medicine = this.selected();
    if (!medicine) return;
    if (!this.confirmArchive()) {
      this.confirmArchive.set(true);
      return;
    }
    const archived = await this.store.archiveMedicine(medicine.id);
    this.confirmArchive.set(false);
    if (!archived) {
      this.editError.set(this.store.error() || 'The medicine could not be archived.');
      return;
    }
    this.closeDetail();
    this.listNotice.set(`${medicine.brand || medicine.generic} was archived. Restore it from the archived list.`);
  }

  async toggleArchived(): Promise<void> {
    const next = !this.showArchived();
    this.showArchived.set(next);
    if (next) await this.store.loadArchivedMedicines();
  }

  async restore(medicine: Medicine): Promise<void> {
    const restored = await this.store.restoreMedicine(medicine.id);
    this.listNotice.set(restored
      ? `${medicine.brand || medicine.generic} is back in the drug master.`
      : this.store.error() || 'The medicine could not be restored.');
  }

  startPriceEdit(): void {
    const medicine = this.selected();
    if (!medicine) return;
    this.priceDraft.set(medicine.unitPrice.toFixed(2));
    this.priceError.set('');
    this.priceNotice.set('');
    this.editingPrice.set(true);
  }

  cancelPriceEdit(): void {
    this.editingPrice.set(false);
    this.priceError.set('');
  }

  async savePriceEdit(): Promise<void> {
    const medicine = this.selected();
    if (!medicine) return;
    const value = Number(this.priceDraft());
    if (!Number.isFinite(value) || value <= 0) {
      this.priceError.set('Enter a unit price greater than zero.');
      return;
    }

    const updated = await this.store.updateMedicinePrice(
      medicine.id,
      Math.round(value * 100) / 100
    );
    if (!updated) {
      this.priceError.set('The unit price could not be updated.');
      return;
    }

    this.selected.set(updated);
    this.editingPrice.set(false);
    this.priceError.set('');
    this.priceNotice.set(
      `Unit price saved as ${formatPrice(updated.unitPrice)}. Audit entry recorded.`
    );
  }

  goToBatches(): void {
    this.selected.set(null);
    this.router.navigate(['/inventory/batches']);
  }

  batchesFor(medicineId: string): Batch[] {
    return this.store.batchesFor(medicineId);
  }

  nextBatch(medicineId: string): Batch | undefined {
    return this.store.nextExpiryFor(medicineId);
  }

  stockLabel(medicine: Medicine): string {
    const state = stockState(medicine);
    if (state === 'out') return 'Out of stock';
    if (state === 'low') return 'Low stock';
    return 'In stock';
  }

  stockVariant(medicine: Medicine): 'success' | 'warning' | 'danger' {
    const state = stockState(medicine);
    if (state === 'out') return 'danger';
    if (state === 'low') return 'warning';
    return 'success';
  }

  meterWidth(medicine: Medicine): number {
    if (medicine.reorderMax <= 0) return 0;
    return Math.min(100, Math.round((medicine.onHand / medicine.reorderMax) * 100));
  }

  batchBadge(batch: Batch): 'success' | 'warning' | 'danger' | 'neutral' {
    const state = expiryState(batch);
    if (state === 'expired') return 'danger';
    if (state === 'critical' || state === 'near') return 'warning';
    if (state === 'quarantined') return 'neutral';
    return 'success';
  }

  batchLabel(batch: Batch): string {
    const state = expiryState(batch);
    if (state === 'expired') return 'Expired';
    if (state === 'quarantined') return 'Quarantined';
    if (state === 'critical') return 'Critical';
    if (state === 'near') return 'Near expiry';
    return 'Healthy';
  }

  exportCsv(): void {
    downloadCsv(
      'drug-master.csv',
      [
        'Generic',
        'Brand',
        'Form',
        'Strength',
        'Class',
        'Schedule',
        'SKU',
        'Barcode',
        'On hand',
        'Reorder min',
        'Reorder max',
        'Unit price',
        'Supplier'
      ],
      this.rows().map((medicine) => [
        medicine.generic,
        medicine.brand,
        medicine.form,
        medicine.strength,
        medicine.category,
        medicine.schedule,
        medicine.sku,
        medicine.barcode,
        medicine.onHand,
        medicine.reorderMin,
        medicine.reorderMax,
        medicine.unitPrice,
        medicine.supplier
      ])
    );
  }
}
