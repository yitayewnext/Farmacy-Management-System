import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucideClipboardList,
  LucidePackageMinus,
  LucideSearch,
  LucideTruck
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  ADJUSTMENT_REASONS,
  AdjustmentDraft,
  AdjustmentReason,
  InventoryStore,
  ReorderSuggestion,
  StockAdjustment,
  formatMoney,
  stockState
} from '../../../core/inventory';
import { ProcurementStore } from '../../../core/procurement';

type Scope = 'reorder' | 'all';

interface Notice {
  message: string;
  tone: 'success' | 'info';
}

@Component({
  selector: 'app-inventory-reorder',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideSearch,
    LucideClipboardList,
    LucidePackageMinus,
    LucideTruck,
    LucideCheck
  ],
  templateUrl: './reorder.html',
  styleUrl: './reorder.scss'
})
export class InventoryReorderComponent {
  readonly scope = signal<Scope>('reorder');
  readonly query = signal('');
  readonly selection = signal<string[]>([]);
  readonly notice = signal<Notice | null>(null);

  readonly reasons = ADJUSTMENT_REASONS;
  readonly formatMoney = formatMoney;

  adjustOpen = false;
  adjustSubmitted = false;
  draft: AdjustmentDraft;

  constructor(
    public store: InventoryStore,
    private readonly procurement: ProcurementStore
  ) {
    this.draft = this.emptyDraft();
  }

  readonly rows = computed<ReorderSuggestion[]>(() => {
    const query = this.query().trim().toLowerCase();

    const base: ReorderSuggestion[] =
      this.scope() === 'reorder'
        ? this.store.reorderRows()
        : this.store
            .medicines()
            .map((medicine) => {
              const suggestedQty = Math.max(medicine.reorderMax - medicine.onHand, 0);
              return {
                medicine,
                suggestedQty,
                estimatedCost: suggestedQty * medicine.unitPrice,
                state: stockState(medicine)
              };
            })
            .sort(
              (a, b) =>
                a.medicine.onHand / Math.max(a.medicine.reorderMin, 1) -
                b.medicine.onHand / Math.max(b.medicine.reorderMin, 1)
            );

    if (!query) return base;

    return base.filter((row) =>
      [row.medicine.brand, row.medicine.generic, row.medicine.supplier, row.medicine.sku]
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  });

  readonly selectedCount = computed(() => this.selection().length);

  readonly selectedCost = computed(() =>
    this.store
      .medicines()
      .filter((medicine) => this.selection().includes(medicine.id))
      .reduce(
        (sum, medicine) =>
          sum + Math.max(medicine.reorderMax - medicine.onHand, 0) * medicine.unitPrice,
        0
      )
  );

  readonly allSelected = computed(
    () =>
      this.rows().length > 0 &&
      this.rows().every((row) => this.selection().includes(row.medicine.id))
  );

  readonly someSelected = computed(() => this.selection().length > 0 && !this.allSelected());

  readonly recentAdjustments = computed(() => this.store.adjustments().slice(0, 6));

  readonly suggestTotal = computed(() =>
    this.store.reorderRows().reduce((sum, row) => sum + row.estimatedCost, 0)
  );

  get batchOptions() {
    return this.store.batchesFor(this.draft.medicineId);
  }

  setScope(scope: Scope): void {
    this.scope.set(scope);
    this.selection.set([]);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  isSelected(medicineId: string): boolean {
    return this.selection().includes(medicineId);
  }

  toggleRow(medicineId: string): void {
    this.selection.update((selected) =>
      selected.includes(medicineId)
        ? selected.filter((id) => id !== medicineId)
        : [...selected, medicineId]
    );
  }

  toggleAll(): void {
    if (this.allSelected()) {
      this.selection.set([]);
      return;
    }

    this.selection.set(this.rows().map((row) => row.medicine.id));
  }

  clearSelection(): void {
    this.selection.set([]);
  }

  async generatePo(): Promise<void> {
    const selected = this.store
      .reorderRows()
      .filter((row) => this.selection().includes(row.medicine.id));
    if (selected.length === 0) return;

    const created = await this.procurement.createFromReorder(
      selected.map((row) => ({
        medicine: row.medicine,
        suggestedQty: row.suggestedQty
      }))
    );
    if (created.length === 0) return;

    const createdMedicines = new Set(created.flatMap((order) => order.lines.map((line) => line.medicineId)));
    this.selection.update((ids) => ids.filter((id) => !createdMedicines.has(id)));

    if (created.length === 1) {
      const order = created[0];
      const supplier = this.procurement.supplierById(order.supplierId);
      this.notice.set({
        message: `${order.number} raised for ${
          supplier?.name ?? 'supplier'
        } — ${order.lines.length} line${
          order.lines.length === 1 ? '' : 's'
        } · ${formatMoney(this.procurement.orderTotal(order))}. Draft saved.`,
        tone: 'success'
      });
      return;
    }

    const total = created.reduce(
      (sum, order) => sum + this.procurement.orderTotal(order),
      0
    );
    this.notice.set({
      message: `${created.length} purchase orders raised across ${
        created.length
      } suppliers · ${formatMoney(total)}. Drafts saved.`,
      tone: 'success'
    });
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  openAdjust(): void {
    this.draft = this.emptyDraft();
    this.adjustSubmitted = false;
    this.adjustOpen = true;
  }

  closeAdjust(): void {
    this.adjustOpen = false;
  }

  setAdjustMedicine(medicineId: string): void {
    this.draft.medicineId = medicineId;
    this.draft.batchId = '';
  }

  setReason(reason: AdjustmentReason): void {
    this.draft.reason = reason;
  }

  get adjustValid(): boolean {
    return !!this.draft.medicineId && !!this.draft.batchId && Number.isInteger(this.draft.qty) && this.draft.qty > 0;
  }

  async saveAdjustment(): Promise<void> {
    if (!this.adjustValid) {
      this.adjustSubmitted = true;
      return;
    }

    const medicine = this.store.medicineById(this.draft.medicineId);
    const adjustment = await this.store.logAdjustment({ ...this.draft });
    if (!adjustment || !medicine) return;

    this.adjustOpen = false;
    this.adjustSubmitted = false;
    this.draft = this.emptyDraft();
    this.notice.set({
      message: `${adjustment.qty} units of ${medicine.brand} removed — ${adjustment.reason}.`,
      tone: 'success'
    });
  }

  stateLabel(row: ReorderSuggestion): string {
    return row.state === 'out' ? 'Out of stock' : 'Below minimum';
  }

  stateVariant(row: ReorderSuggestion): 'danger' | 'warning' {
    return row.state === 'out' ? 'danger' : 'warning';
  }

  meterWidth(row: ReorderSuggestion): number {
    const medicine = row.medicine;
    if (medicine.reorderMax <= 0) return 0;
    return Math.min(100, Math.round((medicine.onHand / medicine.reorderMax) * 100));
  }

  reasonVariant(reason: AdjustmentReason): 'danger' | 'warning' | 'info' | 'neutral' {
    if (reason === 'Expired') return 'danger';
    if (reason === 'Breakage') return 'warning';
    if (reason === 'Damaged') return 'warning';
    if (reason === 'Spilled') return 'info';
    return 'neutral';
  }

  medicineName(adjustment: StockAdjustment): string {
    return this.store.medicineById(adjustment.medicineId)?.brand ?? 'Unknown';
  }

  formatStamp(iso: string): string {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  }

  private emptyDraft(): AdjustmentDraft {
    return {
      medicineId: this.store.medicines()[0]?.id ?? '',
      batchId: '',
      reason: 'Breakage',
      qty: 0,
      note: ''
    };
  }
}
