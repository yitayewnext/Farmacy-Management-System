import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideCheck,
  LucideDownload,
  LucidePackageCheck,
  LucidePackagePlus,
  LucidePrinter,
  LucideSearch,
  LucideTruck,
  LucideX
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { downloadCsv } from '../../../core/csv';
import { DocumentAlign, DocumentService } from '../../../core/documents';
import {
  InventoryStore,
  daysUntil,
  formatDate,
  formatMoney,
  formatPrice,
  isoDaysFromNow
} from '../../../core/inventory';
import {
  GoodsReceipt,
  ProcurementStore,
  ReceiptDraft,
  ReceivedLine
} from '../../../core/procurement';

@Component({
  selector: 'app-procurement-receiving',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideCheck,
    LucideDownload,
    LucidePackageCheck,
    LucidePackagePlus,
    LucidePrinter,
    LucideSearch,
    LucideTruck,
    LucideX
  ],
  templateUrl: './receiving.html',
  styleUrl: './receiving.scss'
})
export class ProcurementReceivingComponent {
  private readonly documents = inject(DocumentService);

  readonly query = signal('');
  readonly selected = signal<GoodsReceipt | null>(null);
  readonly notice = signal<string | null>(null);

  readonly today = isoDaysFromNow(0);
  readonly formatDate = formatDate;
  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;

  newOpen = false;
  newSubmitted = false;
  draft: ReceiptDraft;

  constructor(
    public store: ProcurementStore,
    public inventory: InventoryStore,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {
    this.draft = this.emptyDraft();

    const params = this.route.snapshot.queryParamMap;
    if (params.get('new') === '1') {
      this.openReceive(params.get('po') ?? '');
    }
  }

  readonly rows = computed<GoodsReceipt[]>(() => {
    const query = this.query().trim().toLowerCase();

    return this.store.receipts().filter((receipt) => {
      if (!query) return true;
      const supplier = this.store.supplierById(receipt.supplierId);
      const order = receipt.poId ? this.store.orderById(receipt.poId) : undefined;
      return [receipt.number, receipt.receivedBy, supplier?.name ?? '', order?.number ?? '']
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  });

  get outstandingOrders() {
    return this.store.openOrders();
  }

  get draftOrder() {
    return this.draft.poId ? this.store.orderById(this.draft.poId) : undefined;
  }

  get draftSupplierName(): string {
    if (this.draftOrder) {
      return this.store.supplierById(this.draftOrder.supplierId)?.name ?? 'Supplier';
    }
    const first = this.draft.lines[0];
    if (!first) return 'No supplier selected';
    const medicine = this.inventory.medicineById(first.medicineId);
    return medicine?.supplier ?? 'No supplier selected';
  }

  get draftTotal(): number {
    return this.draft.lines.reduce(
      (sum, line) => sum + line.qty * line.unitCost,
      0
    );
  }

  get draftUnits(): number {
    return this.draft.lines.reduce((sum, line) => sum + (line.qty || 0), 0);
  }

  get draftValid(): boolean {
    if (this.draft.lines.length === 0) return false;
    return this.draft.lines.every((line) => this.lineValid(line));
  }

  supplierName(receipt: GoodsReceipt): string {
    return this.store.supplierById(receipt.supplierId)?.name ?? 'Unknown supplier';
  }

  poNumber(receipt: GoodsReceipt): string {
    if (!receipt.poId) return 'Direct purchase';
    return this.store.orderById(receipt.poId)?.number ?? 'Direct purchase';
  }

  lineValid(line: ReceivedLine): boolean {
    return (
      !!line.medicineId &&
      line.batchNo.trim().length > 0 &&
      !!line.expiry &&
      daysUntil(line.expiry) >= 0 &&
      line.qty > 0 &&
      line.unitCost >= 0
    );
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  view(receipt: GoodsReceipt): void {
    this.selected.set(receipt);
  }

  close(): void {
    this.selected.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  openReceive(poId = ''): void {
    this.draft = this.emptyDraft();
    this.newSubmitted = false;
    if (poId) this.setPo(poId);
    this.newOpen = true;
  }

  closeReceive(): void {
    this.newOpen = false;
  }

  setPo(poId: string): void {
    this.draft.poId = poId;
    const order = poId ? this.store.orderById(poId) : undefined;
    this.draft.lines = order
      ? order.lines
          .filter((line) => line.receivedQty < line.orderedQty)
          .map((line) => {
            const medicine = this.inventory.medicineById(line.medicineId);
            return {
              medicineId: line.medicineId,
              batchNo: '',
              mfgDate: '',
              expiry: '',
              qty: line.orderedQty - line.receivedQty,
              unitCost: line.unitCost,
              shelf: medicine?.shelf ?? ''
            };
          })
      : [];
  }

  addLine(): void {
    const used = new Set(this.draft.lines.map((line) => line.medicineId));
    const next = this.inventory.medicines().find((medicine) => !used.has(medicine.id));
    this.draft.lines.push({
      medicineId: next?.id ?? '',
      batchNo: '',
      mfgDate: '',
      expiry: '',
      qty: 0,
      unitCost: next?.unitPrice ?? 0,
      shelf: next?.shelf ?? ''
    });
  }

  removeLine(index: number): void {
    this.draft.lines.splice(index, 1);
  }

  setLineMedicine(index: number, medicineId: string): void {
    const line = this.draft.lines[index];
    const medicine = this.inventory.medicineById(medicineId);
    if (!line || !medicine) return;
    line.medicineId = medicineId;
    line.unitCost = medicine.unitPrice;
    line.shelf = medicine.shelf;
  }

  lineTotal(line: ReceivedLine): number {
    return line.qty * line.unitCost;
  }

  async saveReceipt(): Promise<void> {
    if (!this.draftValid) {
      this.newSubmitted = true;
      return;
    }

    const receipt = await this.store.receiveDelivery(this.draft);
    if (!receipt) return;

    this.newOpen = false;
    this.newSubmitted = false;
    this.draft = this.emptyDraft();
    this.notice.set(
      `${receipt.number} posted — ${receipt.lines.length} batch${
        receipt.lines.length === 1 ? '' : 'es'
      } added · ${this.store.receiptUnits(receipt)} units received into stock.`
    );
  }

  exportCsv(): void {
    downloadCsv(
      'goods-received.csv',
      ['GRN', 'Received', 'Supplier', 'Purchase order', 'Batches', 'Units', 'Value', 'Received by'],
      this.rows().map((receipt) => [
        receipt.number,
        formatDate(receipt.receivedAt),
        this.supplierName(receipt),
        this.poNumber(receipt),
        receipt.lines.length,
        this.store.receiptUnits(receipt),
        this.store.receiptTotal(receipt),
        receipt.receivedBy
      ])
    );
  }

  printGrn(receipt: GoodsReceipt): void {
    const rows = receipt.lines.map((line) => {
      const medicine = this.inventory.medicineById(line.medicineId);
      return [
        medicine
          ? `${medicine.brand} · ${medicine.generic} ${medicine.strength}`
          : 'Unknown medicine',
        line.batchNo,
        line.mfgDate ? formatDate(line.mfgDate) : '—',
        formatDate(line.expiry),
        `${line.qty}`,
        formatPrice(line.unitCost),
        formatMoney(line.qty * line.unitCost)
      ];
    });

    this.documents.print({
      kind: 'Goods received note',
      title: receipt.number,
      subtitle: `${this.supplierName(receipt)} · ${this.poNumber(receipt)}`,
      fields: [
        { label: 'Supplier', value: this.supplierName(receipt) },
        { label: 'Purchase order', value: this.poNumber(receipt) },
        { label: 'Received', value: formatDate(receipt.receivedAt) },
        { label: 'Received by', value: receipt.receivedBy },
        { label: 'Units inward', value: `${this.store.receiptUnits(receipt)}` },
        { label: 'Receipt value', value: formatMoney(this.store.receiptTotal(receipt)) }
      ],
      sections: [
        {
          heading: 'Received batches',
          table: {
            columns: ['Medicine', 'Batch', 'Mfg', 'Expiry', 'Qty', 'Unit cost', 'Amount'],
            align: ['left', 'left', 'left', 'left', 'right', 'right', 'right'] as DocumentAlign[],
            rows,
            total: [
              'Total',
              '',
              '',
              '',
              `${this.store.receiptUnits(receipt)}`,
              '',
              formatMoney(this.store.receiptTotal(receipt))
            ]
          }
        },
        ...(receipt.note ? [{ heading: 'Receiving note', note: receipt.note }] : [])
      ],
      signatures: ['Received by', 'Checked by', 'Supplier representative']
    });
  }

  viewOrder(receipt: GoodsReceipt): void {
    if (!receipt.poId) return;
    this.close();
    this.router.navigate(['/procurement/purchase-orders'], {
      queryParams: { po: receipt.poId }
    });
  }

  private emptyDraft(): ReceiptDraft {
    return {
      poId: '',
      receivedAt: isoDaysFromNow(0),
      note: '',
      lines: []
    };
  }
}
