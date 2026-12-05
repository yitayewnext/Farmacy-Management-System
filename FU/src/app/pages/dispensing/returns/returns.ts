import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideSearch,
  LucideShieldCheck,
  LucideUndo2
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  DISPENSE_RETURN_REASONS,
  DispenseReturn,
  DispenseReturnDraft,
  DispensingStore,
  REFUND_METHODS,
  ReturnDisposition,
  ReturnableItem
} from '../../../core/dispensing';
import { formatMoney, formatStamp } from '../../../core/inventory';

type DispositionFilter = 'all' | ReturnDisposition;

@Component({
  selector: 'app-dispensing-returns',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideCheck,
    LucideSearch,
    LucideShieldCheck,
    LucideUndo2
  ],
  templateUrl: './returns.html',
  styleUrl: './returns.scss'
})
export class DispensingReturnsComponent {
  readonly query = signal('');
  readonly dispositionFilter = signal<DispositionFilter>('all');
  readonly selected = signal<DispenseReturn | null>(null);
  readonly notice = signal<string | null>(null);

  readonly dispositions: ReturnDisposition[] = ['Restock', 'Quarantine', 'Destroy'];
  readonly reasons = DISPENSE_RETURN_REASONS;
  readonly refundMethods = REFUND_METHODS;
  readonly formatStamp = formatStamp;
  readonly formatMoney = formatMoney;

  newOpen = false;
  newSubmitted = false;
  itemKey = '';
  draft: DispenseReturnDraft = this.emptyDraft();

  readonly counts = computed(() => ({
    all: this.store.returns().length,
    Restock: this.store.returns().filter((item) => item.disposition === 'Restock').length,
    Quarantine: this.store.returns().filter((item) => item.disposition === 'Quarantine').length,
    Destroy: this.store.returns().filter((item) => item.disposition === 'Destroy').length
  }));

  readonly rows = computed<DispenseReturn[]>(() => {
    const filter = this.dispositionFilter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .returns()
      .filter((item) => {
        if (filter !== 'all' && item.disposition !== filter) return false;
        if (!query) return true;
        const patient = this.store.patientById(item.patientId);
        const medicine = this.store.inventory.medicineById(item.medicineId);
        return [
          item.number,
          patient?.name ?? '',
          patient?.code ?? '',
          medicine?.brand ?? '',
          medicine?.generic ?? '',
          item.batchNo,
          item.reason,
          item.disposition,
          item.refundMethod,
          item.loggedBy
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
  });

  get returnables(): ReturnableItem[] {
    return this.draft.patientId ? this.store.returnableItems(this.draft.patientId) : [];
  }

  get selectedItem(): ReturnableItem | undefined {
    return this.returnables.find(
      (item) => item.medicineId === this.draft.medicineId && item.batchId === this.draft.batchId
    );
  }

  constructor(
    public store: DispensingStore,
    private readonly route: ActivatedRoute
  ) {
    const params = this.route.snapshot.queryParamMap;
    const returnId = params.get('return');
    if (returnId) {
      const record = this.store.returns().find((item) => item.id === returnId);
      if (record) this.selected.set(record);
    }
    if (params.get('new') === '1') {
      this.openNew(params.get('patient') ?? '');
    }
  }

  get refundQuote(): { net: number; tax: number; total: number } {
    const item = this.selectedItem;
    return this.store.refundQuote(this.draft.qty, item?.unitPrice ?? 0, item?.taxRate ?? 0);
  }

  get refundTotal(): number {
    return this.refundQuote.total;
  }

  get refundTax(): number {
    return this.refundQuote.tax;
  }

  get controlled(): boolean {
    return this.store.isControlled(this.draft.medicineId);
  }

  get restockBlocked(): boolean {
    return this.controlled && this.draft.disposition === 'Restock';
  }

  get draftValid(): boolean {
    const item = this.selectedItem;
    return (
      !!item &&
      this.draft.qty > 0 &&
      this.draft.qty <= item.available &&
      !this.restockBlocked
    );
  }

  patientName(item: DispenseReturn): string {
    return this.store.patientById(item.patientId)?.name ?? 'Unknown patient';
  }

  patientCode(item: DispenseReturn): string {
    return this.store.patientById(item.patientId)?.code ?? '—';
  }

  medicineName(item: DispenseReturn): string {
    const medicine = this.store.inventory.medicineById(item.medicineId);
    return medicine ? `${medicine.brand} · ${medicine.strength}` : 'Unknown medicine';
  }

  itemLabel(item: ReturnableItem): string {
    const medicine = this.store.inventory.medicineById(item.medicineId);
    return `${medicine?.brand ?? 'Medicine'} · ${item.batchNo} · ${item.available} available`;
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  setDispositionFilter(filter: DispositionFilter): void {
    this.dispositionFilter.set(filter);
  }

  view(item: DispenseReturn): void {
    this.selected.set(item);
  }

  close(): void {
    this.selected.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  async openNew(patientId = ''): Promise<void> {
    const previousDisposition = this.draft.disposition;
    this.draft = this.emptyDraft();
    this.draft.disposition = previousDisposition;
    this.newSubmitted = false;
    this.itemKey = '';
    if (patientId) {
      this.draft.patientId = patientId;
      await this.store.loadReturnables(patientId);
      const first = this.store.returnableItems(patientId)[0];
      if (first) this.applyItem(first);
    }
    this.newOpen = true;
  }

  closeNew(): void {
    this.newOpen = false;
  }

  async onPatientChange(patientId: string): Promise<void> {
    this.draft.patientId = patientId;
    this.draft.medicineId = '';
    this.draft.batchId = '';
    this.itemKey = '';
    await this.store.loadReturnables(patientId);
    if (this.draft.patientId !== patientId) return;
    const first = this.store.returnableItems(patientId)[0];
    if (first) this.applyItem(first);
  }

  onItemChange(key: string): void {
    const item = this.returnables.find(
      (entry) => `${entry.medicineId}:${entry.batchId}` === key
    );
    if (item) this.applyItem(item);
  }

  onQtyChange(value: number): void {
    const item = this.selectedItem;
    const max = item?.available ?? 0;
    this.draft.qty = Math.min(Math.max(Number(value) || 0, 1), Math.max(max, 1));
  }

  setDisposition(disposition: ReturnDisposition): void {
    if (disposition === 'Restock' && this.controlled) return;
    this.draft.disposition = disposition;
  }

  async saveReturn(): Promise<void> {
    if (!this.draftValid) {
      this.newSubmitted = true;
      return;
    }

    const record = await this.store.logReturn(this.draft);
    if (!record) {
      this.newSubmitted = true;
      return;
    }

    const patient = this.store.patientById(record.patientId);
    this.newOpen = false;
    this.newSubmitted = false;
    this.draft = this.emptyDraft();
    this.itemKey = '';
    this.notice.set(
      `${record.number} · ${patient?.name ?? 'Patient'} refunded ${formatMoney(
        record.refund
      )} via ${record.refundMethod.toLowerCase()} — ${record.qty} unit${
        record.qty === 1 ? '' : 's'
      } ${this.store.disposeLabel(record.disposition).toLowerCase()}.`
    );
  }

  private applyItem(item: ReturnableItem): void {
    this.draft.medicineId = item.medicineId;
    this.draft.batchId = item.batchId;
    this.draft.batchNo = item.batchNo;
    this.draft.qty = Math.min(this.draft.qty > 0 ? this.draft.qty : 1, item.available);
    this.itemKey = `${item.medicineId}:${item.batchId}`;
    if (this.store.isControlled(item.medicineId) && this.draft.disposition === 'Restock') {
      this.draft.disposition = 'Quarantine';
    }
  }

  private emptyDraft(): DispenseReturnDraft {
    return {
      patientId: '',
      medicineId: '',
      batchId: '',
      batchNo: '',
      qty: 1,
      reason: DISPENSE_RETURN_REASONS[0],
      disposition: 'Restock',
      refundMethod: 'Cash',
      note: ''
    };
  }
}
