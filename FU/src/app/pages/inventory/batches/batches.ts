import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucideCircleAlert,
  LucideInfo,
  LucidePackage,
  LucidePackagePlus,
  LucideSearch
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  Batch,
  BatchCorrection,
  BatchDraft,
  InventoryStore,
  Medicine,
  daysUntil,
  expiryHint,
  expiryState,
  formatDate,
  formatPrice,
  isoDaysFromNow
} from '../../../core/inventory';

type ExpiryFilter = 'all' | '30' | '60' | '90' | 'expired' | 'quarantined';

interface Notice {
  message: string;
  tone: 'success' | 'info';
}

@Component({
  selector: 'app-inventory-batches',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideSearch,
    LucidePackagePlus,
    LucideCircleAlert,
    LucideCheck,
    LucideInfo,
    LucidePackage
  ],
  templateUrl: './batches.html',
  styleUrl: './batches.scss'
})
export class InventoryBatchesComponent {
  readonly filter = signal<ExpiryFilter>('all');
  readonly query = signal('');
  readonly selected = signal<Batch | null>(null);
  readonly notice = signal<Notice | null>(null);
  readonly correcting = signal(false);
  readonly correctionError = signal('');
  correction: BatchCorrection = { expiry: '', unitCost: 0, location: '', reason: '' };

  receiveOpen = false;
  readonly formatDate = formatDate;
  readonly formatPrice = formatPrice;
  readonly expiryHint = expiryHint;
  readonly daysUntil = daysUntil;
  readonly today = isoDaysFromNow(0);

  receiveSubmitted = false;
  draft: BatchDraft;

  constructor(public store: InventoryStore) {
    this.draft = this.emptyDraft();
  }

  get selectedTitle(): string {
    return this.selected()?.batchNo ?? 'Batch';
  }

  get selectedSubtitle(): string {
    const batch = this.selected();
    if (!batch) return '';
    const medicine = this.medicineOf(batch.medicineId);
    return medicine ? `${medicine.brand} · ${medicine.generic}` : 'Unknown medicine';
  }

  readonly counts = computed(() => {
    const batches = this.store.batches();
    return {
      all: batches.length,
      within30: batches.filter((batch) => this.matches(batch, '30')).length,
      within60: batches.filter((batch) => this.matches(batch, '60')).length,
      within90: batches.filter((batch) => this.matches(batch, '90')).length,
      expired: batches.filter((batch) => this.matches(batch, 'expired')).length,
      quarantined: batches.filter((batch) => this.matches(batch, 'quarantined')).length
    };
  });

  readonly reviewCount = computed(
    () => this.store.criticalBatches().length + this.store.expiredBatches().length
  );

  readonly rows = computed(() => {
    const query = this.query().trim().toLowerCase();
    const filter = this.filter();

    return this.store
      .batches()
      .filter((batch) => this.matches(batch, filter))
      .filter((batch) => {
        if (!query) return true;
        const medicine = this.medicineOf(batch.medicineId);
        return [batch.batchNo, batch.location, medicine?.brand, medicine?.generic]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => a.expiry.localeCompare(b.expiry));
  });

  readonly earliestLabel = computed(() => {
    const next = this.store
      .batches()
      .filter((batch) => daysUntil(batch.expiry) >= 0)
      .sort((a, b) => a.expiry.localeCompare(b.expiry))[0];
    return next ? `Next up: ${next.batchNo} on ${formatDate(next.expiry)}.` : '';
  });

  setFilter(filter: ExpiryFilter): void {
    this.filter.set(filter);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  medicineOf(medicineId: string): Medicine | undefined {
    return this.store.medicineById(medicineId);
  }

  stateOf(batch: Batch) {
    return expiryState(batch);
  }

  stateLabel(batch: Batch): string {
    const state = expiryState(batch);
    if (state === 'expired') return 'Expired';
    if (state === 'quarantined') return 'Quarantined';
    if (state === 'critical') return 'Critical';
    if (state === 'near') return 'Near expiry';
    return 'Healthy';
  }

  stateVariant(batch: Batch): 'success' | 'warning' | 'danger' | 'neutral' {
    const state = expiryState(batch);
    if (state === 'expired') return 'danger';
    if (state === 'critical') return 'danger';
    if (state === 'near') return 'warning';
    if (state === 'quarantined') return 'neutral';
    return 'success';
  }

  toggleDisabled(batch: Batch): boolean {
    return batch.quarantined && daysUntil(batch.expiry) < 0;
  }

  toggleLabel(batch: Batch): string {
    if (batch.quarantined) {
      return daysUntil(batch.expiry) < 0 ? 'Disposal pending' : 'Release';
    }
    return 'Quarantine';
  }

  async toggleQuarantine(batch: Batch): Promise<void> {
    if (this.toggleDisabled(batch)) return;

    const next = !batch.quarantined;
    const updated = await this.store.setQuarantined(batch.id, next);
    if (!updated) return;
    this.selected.update((current) =>
      current && current.id === batch.id ? updated : current
    );
    this.notice.set({
      message: next
        ? `Batch ${batch.batchNo} quarantined. It is blocked from dispensing until released.`
        : `Batch ${batch.batchNo} released back to the FEFO queue.`,
      tone: next ? 'info' : 'success'
    });
  }

  openDetail(batch: Batch): void {
    this.selected.set(batch);
    this.correcting.set(false);
  }

  closeDetail(): void {
    this.selected.set(null);
    this.correcting.set(false);
  }

  startCorrection(batch: Batch): void {
    this.correction = { expiry: batch.expiry.slice(0, 10), unitCost: batch.unitCost ?? 0, location: batch.location, reason: '' };
    this.correctionError.set('');
    this.correcting.set(true);
  }

  async saveCorrection(batch: Batch): Promise<void> {
    if (!this.correction.expiry || !this.correction.reason.trim()) {
      this.correctionError.set('Enter the corrected expiry and the reason for the change.');
      return;
    }
    if (!(this.correction.unitCost >= 0)) {
      this.correctionError.set('The unit cost cannot be negative.');
      return;
    }
    const updated = await this.store.updateBatch(batch.id, this.correction);
    if (!updated) {
      this.correctionError.set(this.store.error() || 'The batch could not be corrected.');
      return;
    }
    this.selected.set(updated);
    this.correcting.set(false);
    this.notice.set({
      tone: 'success',
      message: updated.quarantined && !batch.quarantined
        ? `${updated.batchNo} corrected and quarantined because the new expiry has passed.`
        : `${updated.batchNo} corrected. Audit entry recorded.`
    });
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  fefoPosition(batch: Batch): string {
    const list = this.store.batchesFor(batch.medicineId);
    const index = list.findIndex((item) => item.id === batch.id);
    return index >= 0 ? `${index + 1} of ${list.length}` : '—';
  }

  get selectedMedicine() { return this.store.medicineById(this.draft.medicineId); }

  get batchValid(): boolean {
    return (
      !!this.draft.medicineId &&
      !!this.draft.expiry &&
      !!this.draft.batchNo.trim() &&
      daysUntil(this.draft.expiry) > 0 &&
      Number.isInteger(this.draft.qty) && this.draft.qty > 0
    );
  }

  openReceive(): void {
    this.draft = this.emptyDraft();
    this.receiveSubmitted = false;
    this.receiveOpen = true;
  }

  closeReceive(): void {
    this.receiveOpen = false;
  }

  async saveBatch(): Promise<void> {
    if (!this.batchValid) {
      this.receiveSubmitted = true;
      return;
    }

    const batch = await this.store.addBatch({ ...this.draft });
    if (!batch) return;

    const medicine = this.store.medicineById(batch.medicineId);
    this.receiveOpen = false;
    this.receiveSubmitted = false;
    this.draft = this.emptyDraft();
    this.notice.set({
      message: `Batch ${batch.batchNo} received — ${batch.qty} units added to ${
        medicine ? medicine.brand : 'the catalog'
      }.`,
      tone: 'success'
    });
  }

  private matches(batch: Batch, filter: ExpiryFilter): boolean {
    const days = daysUntil(batch.expiry);
    if (filter === 'all') return true;
    if (filter === 'quarantined') return batch.quarantined;
    if (filter === 'expired') return days < 0;
    return !batch.quarantined && days >= 0 && days <= Number(filter);
  }

  private emptyDraft(): BatchDraft {
    return {
      medicineId: this.store.medicines()[0]?.id ?? '',
      batchNo: '',
      expiry: isoDaysFromNow(365),
      qty: 0,
      unitCost: 0,
      quantityUnit: 'unit',
      location: ''
    };
  }
}
