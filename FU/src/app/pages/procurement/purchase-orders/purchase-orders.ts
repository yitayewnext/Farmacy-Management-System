import { focusRecord } from '../../../core/focus-record';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideCheck,
  LucideClipboardList,
  LucidePackageSearch,
  LucidePlus,
  LucideSearch,
  LucideTruck,
  LucideX
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  InventoryStore,
  formatDate,
  formatMoney,
  formatPrice,
  isoDaysFromNow,
  daysUntil
} from '../../../core/inventory';
import {
  PoDraft,
  PoLineDraft,
  ProcurementStore,
  PurchaseOrder
} from '../../../core/procurement';

type StatusFilter = 'all' | 'open' | 'received' | 'draft';

@Component({
  selector: 'app-procurement-orders',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideCheck,
    LucideClipboardList,
    LucidePackageSearch,
    LucidePlus,
    LucideSearch,
    LucideTruck,
    LucideX
  ],
  templateUrl: './purchase-orders.html',
  styleUrl: './purchase-orders.scss'
})
export class ProcurementOrdersComponent {
  readonly query = signal('');
  readonly statusFilter = signal<StatusFilter>('all');
  readonly selected = signal<PurchaseOrder | null>(null);
  readonly notice = signal<string | null>(null);

  readonly formatDate = formatDate;
  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;

  newOpen = false;
  newSubmitted = false;
  editingOrderId: string | null = null;
  cancelOpen = false;
  cancelReason = '';
  cancelError: string | null = null;
  draft: PoDraft;

  constructor(
    public store: ProcurementStore,
    public inventory: InventoryStore,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {
    this.draft = this.emptyDraft();

    const params = this.route.snapshot.queryParamMap;
    if (params.get('new') === '1') {
      const supplierId = params.get('supplier') ?? '';
      this.openNew(supplierId);
    }

    focusRecord(this.route, 'po', this.store.orders, (record) => this.selected.set(record));
  }

  readonly rows = computed<PurchaseOrder[]>(() => {
    const query = this.query().trim().toLowerCase();
    const filter = this.statusFilter();

    return this.store.orders().filter((order) => {
      if (filter === 'open' && !this.store.isOutstanding(order)) return false;
      if (filter === 'received' && order.status !== 'received') return false;
      if (filter === 'draft' && order.status !== 'draft') return false;
      if (!query) return true;

      const supplier = this.store.supplierById(order.supplierId);
      return [order.number, supplier?.name ?? '', order.createdBy, order.note]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  });

  readonly openCount = computed(
    () => this.store.orders().filter((order) => this.store.isOutstanding(order)).length
  );

  readonly receivedCount = computed(
    () => this.store.orders().filter((order) => order.status === 'received').length
  );

  readonly draftCount = computed(
    () => this.store.orders().filter((order) => order.status === 'draft').length
  );

  get suggestions(): { medicineId: string; orderedQty: number; unitCost: number }[] {
    const supplier = this.store.supplierById(this.draft.supplierId);
    if (!supplier) return [];

    return this.inventory
      .reorderRows()
      .filter((row) => row.medicine.supplier === supplier.name)
      .map((row) => ({
        medicineId: row.medicine.id,
        orderedQty: row.suggestedQty,
        unitCost: row.medicine.unitPrice
      }));
  }

  get draftTotal(): number {
    return this.draft.lines.reduce(
      (sum, line) => sum + line.orderedQty * line.unitCost,
      0
    );
  }

  get draftValid(): boolean {
    if (!this.draft.supplierId || this.draft.lines.length === 0) return false;
    const ids = this.draft.lines.map((line) => line.medicineId);
    if (new Set(ids).size !== ids.length) return false;
    return this.draft.lines.every(
      (line) => !!line.medicineId && line.orderedQty > 0 && line.unitCost >= 0
    );
  }

  supplierName(order: PurchaseOrder): string {
    return this.store.supplierById(order.supplierId)?.name ?? 'Unknown supplier';
  }

  statusLabel(order: PurchaseOrder): string {
    if (order.status === 'sent') return 'Awaiting delivery';
    if (order.status === 'partial') return 'Partially received';
    if (order.status === 'received') return 'Received';
    if (order.status === 'cancelled') return 'Cancelled';
    return 'Draft';
  }

  statusVariant(
    order: PurchaseOrder
  ): 'success' | 'info' | 'warning' | 'neutral' | 'danger' {
    if (order.status === 'received') return 'success';
    if (order.status === 'partial') return 'warning';
    if (order.status === 'sent') return this.store.isOverdue(order) ? 'danger' : 'info';
    return 'neutral';
  }

  expectedHint(order: PurchaseOrder): string {
    if (order.status === 'cancelled') return 'Cancelled';
    if (order.status === 'received') return 'Delivered';
    const days = daysUntil(order.expectedAt);
    if (days < 0) return `${Math.abs(days)} days overdue`;
    if (days === 0) return 'Due today';
    return `in ${days} days`;
  }

  setStatusFilter(filter: StatusFilter): void {
    this.statusFilter.set(filter);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  view(order: PurchaseOrder): void {
    this.selected.set(order);
    this.cancelOpen = false;
    this.cancelReason = '';
    this.cancelError = null;
  }

  close(): void {
    this.selected.set(null);
    this.cancelOpen = false;
    this.cancelReason = '';
    this.cancelError = null;
  }

  requestCancel(): void {
    const order = this.selected();
    if (!order) return;
    this.cancelOpen = true;
    this.cancelReason = '';
    this.cancelError = this.store.cancelBlockReason(order);
  }

  closeCancel(): void {
    this.cancelOpen = false;
    this.cancelReason = '';
    this.cancelError = null;
  }

  async confirmCancel(): Promise<void> {
    const order = this.selected();
    if (!order) return;

    const updated = await this.store.cancelOrder(order.id, this.cancelReason);
    if (!updated) {
      this.cancelError = this.store.cancelBlockReason(order) ?? 'The order could not be cancelled.';
      return;
    }

    this.selected.set(updated);
    this.cancelOpen = false;
    this.cancelError = null;
    this.cancelReason = '';
    this.notice.set(
      `${updated.number} cancelled — outstanding quantities are closed; received stock stays on hand.`
    );
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  openEdit(order: PurchaseOrder): void {
    this.draft = {
      supplierId: order.supplierId,
      expectedAt: order.expectedAt.slice(0, 10),
      note: order.note,
      lines: order.lines.map((line) => ({ medicineId: line.medicineId, orderedQty: line.orderedQty, unitCost: line.unitCost }))
    };
    this.editingOrderId = order.id;
    this.newSubmitted = false;
    this.selected.set(null);
    this.newOpen = true;
  }

  openNew(supplierId = ''): void {
    this.editingOrderId = null;
    this.draft = this.emptyDraft();
    if (supplierId) {
      this.draft.supplierId = supplierId;
    }
    this.newSubmitted = false;
    this.newOpen = true;
  }

  closeNew(): void {
    this.newOpen = false;
    this.editingOrderId = null;
  }

  setSupplier(supplierId: string): void {
    this.draft.supplierId = supplierId;
    this.draft.lines = [];
  }

  applySuggestions(): void {
    this.draft.lines = this.suggestions.map((item) => ({ ...item }));
  }

  addLine(): void {
    const used = new Set(this.draft.lines.map((line) => line.medicineId));
    const next = this.inventory.medicines().find((medicine) => !used.has(medicine.id));
    this.draft.lines.push({
      medicineId: next?.id ?? '',
      orderedQty: 0,
      unitCost: next?.unitPrice ?? 0
    });
  }

  removeLine(index: number): void {
    this.draft.lines.splice(index, 1);
  }

  setLineMedicine(index: number, medicineId: string): void {
    const line = this.draft.lines[index];
    if (!line) return;
    line.medicineId = medicineId;
    const medicine = this.inventory.medicineById(medicineId);
    if (medicine) line.unitCost = medicine.unitPrice;
  }

  lineTotal(line: PoLineDraft): number {
    return line.orderedQty * line.unitCost;
  }

  async sendOrder(order: PurchaseOrder): Promise<void> {
    const updated = await this.store.sendOrder(order.id);
    if (!updated) return;
    this.selected.set(updated);
    this.notice.set(order.number + " marked as sent.");
  }

  async saveOrder(): Promise<void> {
    if (!this.draftValid) {
      this.newSubmitted = true;
      return;
    }

    const editingId = this.editingOrderId;
    const order = editingId
      ? await this.store.updatePo(editingId, this.draft)
      : await this.store.createPo(this.draft);
    if (!order) return;

    this.newOpen = false;
    this.newSubmitted = false;
    this.editingOrderId = null;
    if (editingId) {
      this.notice.set(`${order.number} updated — ${order.lines.length} line${order.lines.length === 1 ? '' : 's'} · ${formatMoney(this.store.orderTotal(order))}.`);
      return;
    }
    this.notice.set(
      `${order.number} raised for ${this.supplierName(order)} — ${
        order.lines.length
      } line${order.lines.length === 1 ? '' : 's'} · ${formatMoney(
        this.store.orderTotal(order)
      )}. Draft saved.`
    );
  }

  receive(order: PurchaseOrder): void {
    this.close();
    this.router.navigate(['/procurement/receiving'], {
      queryParams: { po: order.id, new: 1 }
    });
  }

  private emptyDraft(): PoDraft {
    return {
      supplierId: '',
      expectedAt: isoDaysFromNow(7),
      note: '',
      lines: []
    };
  }
}
