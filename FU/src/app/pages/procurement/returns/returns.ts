import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideCheck,
  LucideDownload,
  LucidePrinter,
  LucideRotateCcw,
  LucideSearch,
  LucideUndo2
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { downloadCsv } from '../../../core/csv';
import { DocumentAlign, DocumentService } from '../../../core/documents';
import { Batch, InventoryStore, formatDate, formatMoney, formatPrice } from '../../../core/inventory';
import {
  ProcurementStore,
  PurchaseReturn,
  RETURN_REASONS,
  ReturnDraft,
  ReturnReason
} from '../../../core/procurement';

type StatusFilter = 'all' | 'pending' | 'credited';

@Component({
  selector: 'app-procurement-returns',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideCheck,
    LucideDownload,
    LucidePrinter,
    LucideRotateCcw,
    LucideSearch,
    LucideUndo2
  ],
  templateUrl: './returns.html',
  styleUrl: './returns.scss'
})
export class ProcurementReturnsComponent {
  private readonly documents = inject(DocumentService);

  readonly query = signal('');
  readonly statusFilter = signal<StatusFilter>('all');
  readonly selected = signal<PurchaseReturn | null>(null);
  readonly notice = signal<string | null>(null);

  readonly reasons = RETURN_REASONS;
  readonly formatDate = formatDate;
  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;

  newOpen = false;
  newSubmitted = false;
  draft: ReturnDraft;

  constructor(
    public store: ProcurementStore,
    public inventory: InventoryStore
  ) {
    this.draft = this.emptyDraft();
  }

  readonly rows = computed<PurchaseReturn[]>(() => {
    const query = this.query().trim().toLowerCase();
    const filter = this.statusFilter();

    return this.store.returns().filter((item) => {
      if (filter !== 'all' && item.status !== filter) return false;
      if (!query) return true;
      const supplier = this.store.supplierById(item.supplierId);
      const medicine = this.inventory.medicineById(item.medicineId);
      return [
        item.number,
        item.batchNo,
        item.reason,
        item.creditNote,
        supplier?.name ?? '',
        medicine?.brand ?? ''
      ]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  });

  readonly pendingCount = computed(
    () => this.store.returns().filter((item) => item.status === 'pending').length
  );

  readonly creditedCount = computed(
    () => this.store.returns().filter((item) => item.status === 'credited').length
  );

  get supplierBatches(): Batch[] {
    return this.store.batchesForSupplier(this.draft.supplierId);
  }

  get selectedBatch(): Batch | undefined {
    return this.inventory.batches().find((batch) => batch.id === this.draft.batchId);
  }

  get maxQty(): number {
    return this.selectedBatch?.qty ?? 0;
  }

  get draftValid(): boolean {
    return (
      !!this.draft.supplierId &&
      !!this.draft.batchId &&
      this.draft.qty > 0 &&
      this.draft.qty <= this.maxQty
    );
  }

  get draftValue(): number {
    const batch = this.selectedBatch;
    if (!batch) return 0;
    const medicine = this.inventory.medicineById(batch.medicineId);
    return (medicine?.unitPrice ?? 0) * Math.max(this.draft.qty, 0);
  }

  supplierName(item: PurchaseReturn): string {
    return this.store.supplierById(item.supplierId)?.name ?? 'Unknown supplier';
  }

  medicineName(item: PurchaseReturn): string {
    return this.inventory.medicineById(item.medicineId)?.brand ?? 'Unknown medicine';
  }

  batchLabel(batch: Batch): string {
    const medicine = this.inventory.medicineById(batch.medicineId);
    return `${batch.batchNo} · ${medicine?.brand ?? 'Unknown'} · ${batch.qty} units · exp ${formatDate(batch.expiry)}`;
  }

  reasonVariant(reason: ReturnReason): 'danger' | 'warning' | 'info' | 'neutral' {
    if (reason === 'Recall') return 'danger';
    if (reason === 'Damaged in transit') return 'warning';
    if (reason === 'Short expiry') return 'warning';
    if (reason === 'Wrong item') return 'info';
    return 'neutral';
  }

  statusLabel(item: PurchaseReturn): string {
    if (item.status === 'cancelled') return 'Cancelled';
    return item.status === 'credited' ? 'Credited' : 'Credit pending';
  }

  statusVariant(item: PurchaseReturn): 'success' | 'warning' | 'neutral' {
    if (item.status === 'cancelled') return 'neutral';
    return item.status === 'credited' ? 'success' : 'warning';
  }

  setStatusFilter(filter: StatusFilter): void {
    this.statusFilter.set(filter);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  view(item: PurchaseReturn): void {
    this.creditNote = "";
    this.selected.set(item);
  }

  close(): void {
    this.selected.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  openNew(): void {
    this.draft = this.emptyDraft();
    this.newSubmitted = false;
    this.newOpen = true;
  }

  closeNew(): void {
    this.newOpen = false;
  }

  setSupplier(supplierId: string): void {
    this.draft.supplierId = supplierId;
    this.draft.batchId = '';
  }

  setReason(reason: ReturnReason): void {
    this.draft.reason = reason;
  }

  async saveReturn(): Promise<void> {
    if (!this.draftValid) {
      this.newSubmitted = true;
      return;
    }

    const record = await this.store.logReturn(this.draft);
    if (!record) return;

    const medicine = this.inventory.medicineById(record.medicineId);
    this.newOpen = false;
    this.newSubmitted = false;
    this.draft = this.emptyDraft();
    this.notice.set(
      `${record.qty} units of ${medicine?.brand ?? 'medicine'} returned to ${this.supplierName(
        record
      )} — credit pending for ${formatMoney(
        this.store.returnTotal(record)
      )}.`
    );
  }

  exportCsv(): void {
    downloadCsv(
      'supplier-returns.csv',
      [
        'Return',
        'Logged',
        'Supplier',
        'Medicine',
        'Batch',
        'Qty',
        'Reason',
        'Unit value',
        'Credit value',
        'Credit note',
        'Status'
      ],
      this.rows().map((item) => [
        item.number,
        formatDate(item.createdAt),
        this.supplierName(item),
        this.medicineName(item),
        item.batchNo,
        item.qty,
        item.reason,
        item.unitValue,
        this.store.returnTotal(item),
        item.creditNote,
        this.statusLabel(item)
      ])
    );
  }

  printCreditNote(item: PurchaseReturn): void {
    const medicine = this.inventory.medicineById(item.medicineId);
    const description = medicine
      ? `${medicine.brand} · ${medicine.generic} ${medicine.strength}`
      : 'Unknown medicine';

    this.documents.print({
      kind: 'Credit note',
      title: item.creditNote,
      subtitle: `${item.number} · ${this.supplierName(item)}`,
      fields: [
        { label: 'Supplier', value: this.supplierName(item) },
        { label: 'Return', value: item.number },
        { label: 'Logged', value: formatDate(item.createdAt) },
        { label: 'Status', value: this.statusLabel(item) },
        { label: 'Reason', value: item.reason },
        { label: 'Batch', value: item.batchNo },
        { label: 'Quantity returned', value: `${item.qty}` },
        { label: 'Credit value', value: formatMoney(this.store.returnTotal(item)) }
      ],
      sections: [
        {
          heading: 'Credit claimed',
          table: {
            columns: ['Description', 'Batch', 'Qty', 'Unit value', 'Credit'],
            align: ['left', 'left', 'right', 'right', 'right'] as DocumentAlign[],
            rows: [
              [
                description,
                item.batchNo,
                `${item.qty}`,
                formatPrice(item.unitValue),
                formatMoney(this.store.returnTotal(item))
              ]
            ],
            total: ['Total credit', '', `${item.qty}`, '', formatMoney(this.store.returnTotal(item))]
          }
        },
        ...(item.note ? [{ heading: 'Note', note: item.note }] : [])
      ],
      signatures: ['Supplier authorised', 'Pharmacy representative', 'Finance'],
      footer: `Credit note ${item.creditNote} raised against supplier return ${item.number}.`
    });
  }

  creditNote = "";
  cancelReason = "";

  async cancelReturn(item: PurchaseReturn): Promise<void> {
    const updated = await this.store.cancelReturn(item.id, this.cancelReason);
    if (!updated) return;
    this.cancelReason = "";
    this.selected.set(updated);
    this.notice.set(`${item.number} cancelled and ${item.qty} unit(s) put back on batch ${item.batchNo}.`);
  }

  async markCredited(item: PurchaseReturn): Promise<void> {
    const updated = await this.store.markCredited(item.id, this.creditNote);
    if (!updated) return;
    this.creditNote = "";
    this.selected.set(updated);
    this.notice.set(`${item.creditNote} marked as credited by ${this.supplierName(item)}.`);
  }

  private emptyDraft(): ReturnDraft {
    return {
      supplierId: '',
      batchId: '',
      qty: 0,
      reason: 'Damaged in transit',
      creditNote: '',
      note: ''
    };
  }
}
