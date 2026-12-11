import { Injectable, computed, inject } from '@angular/core';
import { forkJoin, map } from 'rxjs';
import { ApiClient } from './api/api-client';
import type {
  CreateGoodsReceiptRequest, CreatePurchaseOrderRequest, CreatePurchaseReturnRequest,
  GoodsReceiptDto, PurchaseOrderDto, PurchaseReturnDto, SupplierDto, SupplierRequest
} from './api/generated.models';
import { upsert, workspaceData } from './api/workspace-data';
import {
  Batch,
  InventoryStore,
  Medicine,
  daysUntil,
  isoDaysFromNow
} from './inventory';

export type SupplierStatus = 'active' | 'on-hold';

export type PaymentTerms =
  | 'Advance payment'
  | 'Cash on delivery'
  | 'Net 15'
  | 'Net 30'
  | 'Net 45';

export type PaymentMethod = 'Bank transfer' | 'Cheque' | 'Telebirr';

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  tin: string;
  license: string;
  terms: PaymentTerms;
  creditLimit: number;
  creditUsed: number;
  paymentMethod: PaymentMethod;
  bankAccount: string;
  status: SupplierStatus;
  leadTimeDays: number;
  onTimeRate: number;
  catalog: string[];
  notes: string;
  isArchived?: boolean;
}

export type PoStatus = 'draft' | 'sent' | 'partial' | 'received' | 'cancelled';

export interface PurchaseOrderLine {
  id: string;
  medicineId: string;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
}

export interface PurchaseOrder {
  id: string;
  number: string;
  supplierId: string;
  status: PoStatus;
  createdAt: string;
  expectedAt: string;
  createdBy: string;
  lines: PurchaseOrderLine[];
  note: string;
  cancelledAt?: string | null;
  cancelReason?: string;
  branchId?: string;
  /** Server-calculated: the open order value exceeds the supplier's available credit. */
  creditWarning?: string | null;
}

export interface ReceivedLine {
  medicineId: string;
  batchNo: string;
  mfgDate: string;
  expiry: string;
  qty: number;
  unitCost: number;
  shelf: string;
}

export interface GoodsReceipt {
  id: string;
  number: string;
  poId: string | null;
  supplierId: string;
  receivedAt: string;
  receivedBy: string;
  lines: ReceivedLine[];
  note: string;
}

export type ReturnReason =
  | 'Damaged in transit'
  | 'Wrong item'
  | 'Short expiry'
  | 'Short quantity'
  | 'Recall';

export type ReturnStatus = 'pending' | 'credited' | 'cancelled';

export interface PurchaseReturn {
  id: string;
  number: string;
  supplierId: string;
  medicineId: string;
  batchId: string;
  batchNo: string;
  qty: number;
  unitValue: number;
  reason: ReturnReason;
  status: ReturnStatus;
  creditNote: string;
  createdAt: string;
  note: string;
}

export interface SupplierDraft {
  /** Medicine ids the supplier carries; omitted keeps the current catalog. */
  catalog?: string[];
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  tin: string;
  terms: PaymentTerms;
  creditLimit: number;
  paymentMethod: PaymentMethod;
  leadTimeDays: number;
  notes: string;
}

export interface PoLineDraft {
  medicineId: string;
  orderedQty: number;
  unitCost: number;
}

export interface PoDraft {
  supplierId: string;
  expectedAt: string;
  note: string;
  lines: PoLineDraft[];
}

export interface ReceiptDraft {
  poId: string;
  receivedAt: string;
  note: string;
  lines: ReceivedLine[];
}

export interface ReturnDraft {
  supplierId: string;
  batchId: string;
  qty: number;
  reason: ReturnReason;
  creditNote: string;
  note: string;
}

export const PAYMENT_TERMS: PaymentTerms[] = [
  'Advance payment',
  'Cash on delivery',
  'Net 15',
  'Net 30',
  'Net 45'
];

export const RETURN_REASONS: ReturnReason[] = [
  'Damaged in transit',
  'Wrong item',
  'Short expiry',
  'Short quantity',
  'Recall'
];

interface ProcurementSnapshot {
  suppliers: Supplier[];
  orders: PurchaseOrder[];
  receipts: GoodsReceipt[];
  returns: PurchaseReturn[];
  archivedSuppliers: Supplier[];
}

@Injectable({ providedIn: 'root' })
export class ProcurementStore {
  private readonly api = inject(ApiClient);
  private readonly inventory = inject(InventoryStore);
  private readonly state = workspaceData<ProcurementSnapshot>({
    suppliers: [], orders: [], receipts: [], returns: [], archivedSuppliers: []
  });

  readonly loading = this.state.loading;
  readonly busy = this.state.busy;
  readonly error = this.state.error;
  readonly suppliers = computed(() => this.state.data().suppliers);
  readonly orders = computed(() => this.state.data().orders);
  readonly receipts = computed(() => this.state.data().receipts);
  readonly returns = computed(() => this.state.data().returns);
  readonly archivedSuppliers = computed(() => this.state.data().archivedSuppliers);

  load(): Promise<void> {
    const options = { params: { branchId: this.state.user()?.branchId } };
    return this.state.load(() => forkJoin({
      suppliers: this.api.allPages<SupplierDto>('procurement/suppliers'),
      orders: this.api.allPages<PurchaseOrderDto>('procurement/orders', options),
      receipts: this.api.allPages<GoodsReceiptDto>('procurement/receipts', options),
      returns: this.api.allPages<PurchaseReturnDto>('procurement/returns', options)
    }).pipe(map(({ suppliers, orders, receipts, returns }) => ({
      suppliers: suppliers.map(mapSupplier),
      orders: orders.map(mapOrder),
      receipts: receipts.map(mapReceipt),
      returns: returns.map(mapReturn),
      archivedSuppliers: this.state.data().archivedSuppliers
    }))), 'Could not load procurement.');
  }

  readonly activeSuppliers = computed(() =>
    this.suppliers().filter((supplier) => supplier.status === 'active')
  );

  readonly onHoldCount = computed(
    () => this.suppliers().filter((supplier) => supplier.status === 'on-hold').length
  );

  readonly openOrders = computed(() =>
    this.orders().filter(
      (order) => order.status === 'sent' || order.status === 'partial'
    )
  );

  readonly draftOrders = computed(() =>
    this.orders().filter((order) => order.status === 'draft')
  );

  readonly overdueOrders = computed(() =>
    this.openOrders().filter(
      (order) => daysUntil(order.expectedAt) < 0
    )
  );

  readonly incomingValue = computed(() =>
    this.openOrders().reduce(
      (sum, order) =>
        sum +
        order.lines.reduce(
          (lineSum, item) =>
            lineSum +
            Math.max(item.orderedQty - item.receivedQty, 0) * item.unitCost,
          0
        ),
      0
    )
  );

  readonly incomingUnits = computed(() =>
    this.openOrders().reduce(
      (sum, order) =>
        sum +
        order.lines.reduce(
          (lineSum, item) => lineSum + Math.max(item.orderedQty - item.receivedQty, 0),
          0
        ),
      0
    )
  );

  readonly creditUsed = computed(() =>
    this.suppliers().reduce((sum, supplier) => sum + supplier.creditUsed, 0)
  );

  readonly creditLimit = computed(() =>
    this.suppliers().reduce((sum, supplier) => sum + supplier.creditLimit, 0)
  );

  readonly pendingReturns = computed(() =>
    this.returns().filter((item) => item.status === 'pending')
  );

  readonly pendingCredit = computed(() =>
    this.pendingReturns().reduce((sum, item) => sum + item.qty * item.unitValue, 0)
  );

  readonly returnsValue = computed(() =>
    this.returns().reduce((sum, item) => sum + item.qty * item.unitValue, 0)
  );

  supplierById(id: string): Supplier | undefined {
    return this.suppliers().find((supplier) => supplier.id === id);
  }

  supplierByName(name: string): Supplier | undefined {
    return this.suppliers().find((supplier) => supplier.name === name);
  }

  orderById(id: string): PurchaseOrder | undefined {
    return this.orders().find((order) => order.id === id);
  }

  receiptById(id: string): GoodsReceipt | undefined {
    return this.receipts().find((receipt) => receipt.id === id);
  }

  receiptForPo(poId: string): GoodsReceipt | undefined {
    return this.receipts().find((receipt) => receipt.poId === poId);
  }

  orderTotal(order: PurchaseOrder): number {
    return order.lines.reduce(
      (sum, item) => sum + item.orderedQty * item.unitCost,
      0
    );
  }

  orderReceivedTotal(order: PurchaseOrder): number {
    return order.lines.reduce(
      (sum, item) => sum + item.receivedQty * item.unitCost,
      0
    );
  }

  orderUnits(order: PurchaseOrder): number {
    return order.lines.reduce((sum, item) => sum + item.orderedQty, 0);
  }

  outstandingUnits(order: PurchaseOrder): number {
    return order.lines.reduce(
      (sum, item) => sum + Math.max(item.orderedQty - item.receivedQty, 0),
      0
    );
  }

  isOutstanding(order: PurchaseOrder): boolean {
    return order.status === 'sent' || order.status === 'partial';
  }

  isOverdue(order: PurchaseOrder): boolean {
    return this.isOutstanding(order) && daysUntil(order.expectedAt) < 0;
  }

  receiptTotal(receipt: GoodsReceipt): number {
    return receipt.lines.reduce((sum, item) => sum + item.qty * item.unitCost, 0);
  }

  receiptUnits(receipt: GoodsReceipt): number {
    return receipt.lines.reduce((sum, item) => sum + item.qty, 0);
  }

  returnTotal(item: PurchaseReturn): number {
    return item.qty * item.unitValue;
  }

  returnSupplier(item: PurchaseReturn): Supplier | undefined {
    return this.supplierById(item.supplierId);
  }

  catalogFor(supplierId: string): Medicine[] {
    const supplier = this.supplierById(supplierId);
    if (!supplier) return [];
    return this.inventory.medicines().filter((medicine) =>
      supplier.catalog.includes(medicine.id) || medicine.supplierId === supplierId
    );
  }

  batchesForSupplier(supplierId: string): Batch[] {
    const supplier = this.supplierById(supplierId);
    if (!supplier) return [];

    return this.inventory
      .batches()
      .filter((batch) => {
        const medicine = this.inventory.medicineById(batch.medicineId);
        return batch.qty > 0 && (batch.supplierId === supplierId || (!batch.supplierId && medicine?.supplierId === supplierId));
      })
      .sort((a, b) => a.expiry.localeCompare(b.expiry));
  }

  async addSupplier(draft: SupplierDraft): Promise<Supplier | undefined> {
    const result = await this.state.save(
      this.api.post<SupplierDto>('procurement/suppliers', supplierRequest(draft)),
      'Could not add the supplier.', (item) => this.updateSupplierState(item)
    );
    return result && mapSupplier(result);
  }

  async updateSupplier(id: string, draft: SupplierDraft): Promise<Supplier | undefined> {
    const existing = this.supplierById(id);
    if (!existing) return undefined;
    const result = await this.state.save(
      this.api.put<SupplierDto>(`procurement/suppliers/${id}`, supplierRequest(draft, existing)),
      'Could not update the supplier.', (item) => this.updateSupplierState(item)
    );
    if (result) void this.inventory.load();
    return result && mapSupplier(result);
  }

  async toggleSupplierHold(id: string): Promise<Supplier | undefined> {
    const supplier = this.supplierById(id);
    if (!supplier) return undefined;
    const result = await this.state.save(
      this.api.post<SupplierDto>(`procurement/suppliers/${id}/status`, {
        status: supplier.status === 'active' ? 'on-hold' : 'active'
      }),
      'Could not update supplier status.', (item) => this.updateSupplierState(item)
    );
    return result && mapSupplier(result);
  }

  async archiveSupplier(id: string): Promise<Supplier | undefined> {
    const result = await this.state.save(
      this.api.post<SupplierDto>(`procurement/suppliers/${id}/archive`), 'Could not archive the supplier.',
      (item) => this.state.update((state) => ({
        ...state,
        suppliers: state.suppliers.filter((supplier) => supplier.id !== id),
        archivedSuppliers: upsert(state.archivedSuppliers, mapSupplier(item))
      })));
    return result && mapSupplier(result);
  }

  async restoreSupplier(id: string): Promise<Supplier | undefined> {
    const result = await this.state.save(
      this.api.post<SupplierDto>(`procurement/suppliers/${id}/restore`), 'Could not restore the supplier.',
      (item) => this.state.update((state) => ({
        ...state,
        suppliers: upsert(state.suppliers, mapSupplier(item)),
        archivedSuppliers: state.archivedSuppliers.filter((supplier) => supplier.id !== id)
      })));
    return result && mapSupplier(result);
  }

  loadArchivedSuppliers(): Promise<boolean> {
    return this.state.query(
      this.api.allPages<SupplierDto>('procurement/suppliers', { params: { archived: true } }),
      'Could not load archived suppliers.',
      (items) => this.state.update((state) => ({ ...state, archivedSuppliers: items.map(mapSupplier) })));
  }

  archiveBlockReason(supplierId: string): string | null {
    const open = this.orders().filter((order) =>
      order.supplierId === supplierId && ['draft', 'sent', 'partial'].includes(order.status)).length;
    return open > 0 ? `Receive or cancel the ${open} open order(s) first.` : null;
  }

  async createFromReorder(items: { medicine: Medicine; suggestedQty: number }[]): Promise<PurchaseOrder[]> {
    const groups = new Map<string, PoLineDraft[]>();
    for (const { medicine, suggestedQty } of items) {
      const supplier = medicine.supplierId ? this.supplierById(medicine.supplierId) : undefined;
      if (!supplier || supplier.status !== 'active' || suggestedQty <= 0) {
        this.state.fail(null, 'Each selected medicine needs an active preferred supplier and a positive reorder quantity.');
        return [];
      }
      const line = { medicineId: medicine.id, orderedQty: suggestedQty, unitCost: medicine.costPrice };
      groups.set(supplier.id, [...(groups.get(supplier.id) ?? []), line]);
    }

    const orders: PurchaseOrder[] = [];
    for (const [supplierId, lines] of groups) {
      const supplier = this.supplierById(supplierId);
      const order = await this.createPo({
        supplierId, lines, note: 'Created from reorder suggestions',
        expectedAt: isoDaysFromNow(Math.max(1, supplier?.leadTimeDays ?? 1))
      });
      if (!order) break;
      orders.push(order);
    }
    return orders;
  }

  async createPo(draft: PoDraft): Promise<PurchaseOrder | undefined> {
    const request: CreatePurchaseOrderRequest = {
      supplierId: draft.supplierId, branchId: this.state.user()?.branchId ?? null,
      expectedAt: draft.expectedAt, note: draft.note.trim(), lines: draft.lines
    };
    const result = await this.state.save(this.api.post<PurchaseOrderDto>('procurement/orders', request),
      'Could not create the purchase order.', (item) => this.updateOrderState(item));
    return result && mapOrder(result);
  }

  async updatePo(id: string, draft: PoDraft): Promise<PurchaseOrder | undefined> {
    const existing = this.orders().find((order) => order.id === id);
    const request: CreatePurchaseOrderRequest = {
      supplierId: draft.supplierId, branchId: existing?.branchId ?? this.state.user()?.branchId ?? null,
      expectedAt: draft.expectedAt, note: draft.note.trim(), lines: draft.lines
    };
    const result = await this.state.save(this.api.put<PurchaseOrderDto>(`procurement/orders/${id}`, request),
      'Could not update the purchase order.', (item) => this.updateOrderState(item));
    return result && mapOrder(result);
  }

  async sendOrder(id: string): Promise<PurchaseOrder | undefined> {
    const result = await this.state.save(this.api.post<PurchaseOrderDto>(`procurement/orders/${id}/send`),
      'Could not mark the purchase order as sent.', (item) => this.updateOrderState(item));
    return result && mapOrder(result);
  }

  async cancelOrder(id: string, reason = ''): Promise<PurchaseOrder | undefined> {
    const result = await this.state.save(
      this.api.post<PurchaseOrderDto>(`procurement/orders/${id}/cancel`, { reason: reason.trim() }),
      'Could not cancel the purchase order.', (item) => this.updateOrderState(item));
    return result && mapOrder(result);
  }

  cancelBlockReason(order: PurchaseOrder): string | null {
    if (order.status === 'cancelled') return 'This order is already cancelled.';
    if (order.status === 'received' || order.lines.some((line) => line.receivedQty > 0)) {
      return 'Orders with received stock cannot be cancelled.';
    }
    return null;
  }

  async receiveDelivery(draft: ReceiptDraft): Promise<GoodsReceipt | undefined> {
    const request: CreateGoodsReceiptRequest = {
      purchaseOrderId: draft.poId || null, supplierId: null,
      branchId: this.state.user()?.branchId ?? null, note: draft.note.trim(),
      lines: draft.lines.map(({ qty, mfgDate, ...line }) => ({ ...line, quantity: qty, mfgDate: mfgDate || null }))
    };
    const result = await this.state.save(
      this.api.post<GoodsReceiptDto>('procurement/receipts', request), 'Could not receive the delivery.',
      async (item) => {
        this.state.update((state) => ({ ...state, receipts: upsert(state.receipts, mapReceipt(item)) }));
        await Promise.all([this.load(), this.inventory.load()]);
      });
    return result && mapReceipt(result);
  }

  async logReturn(draft: ReturnDraft): Promise<PurchaseReturn | undefined> {
    const request: CreatePurchaseReturnRequest = {
      supplierId: draft.supplierId, batchId: draft.batchId, quantity: draft.qty,
      reason: draft.reason, note: draft.note.trim()
    };
    const result = await this.state.save(
      this.api.post<PurchaseReturnDto>('procurement/returns', request), 'Could not record the supplier return.',
      async (item) => {
        this.state.update((state) => ({ ...state, returns: upsert(state.returns, mapReturn(item)) }));
        await this.inventory.load();
      });
    return result && mapReturn(result);
  }

  async markCredited(id: string, creditNote: string): Promise<PurchaseReturn | undefined> {
    const result = await this.state.save(
      this.api.post<PurchaseReturnDto>(`procurement/returns/${id}/credit`, { creditNote: creditNote.trim() }),
      'Could not credit the supplier return.', async (item) => {
        this.state.update((state) => ({ ...state, returns: upsert(state.returns, mapReturn(item)) }));
        await this.load();
      });
    return result && mapReturn(result);
  }

  async cancelReturn(id: string, reason: string): Promise<PurchaseReturn | undefined> {
    const result = await this.state.save(
      this.api.post<PurchaseReturnDto>(`procurement/returns/${id}/cancel`, { reason: reason.trim() }),
      'Could not cancel the supplier return.', async (item) => {
        this.state.update((state) => ({ ...state, returns: upsert(state.returns, mapReturn(item)) }));
        await this.inventory.load();
      });
    return result && mapReturn(result);
  }

  private updateSupplierState(item: SupplierDto) {
    this.state.update((state) => ({ ...state, suppliers: upsert(state.suppliers, mapSupplier(item)) }));
  }

  private updateOrderState(item: PurchaseOrderDto) {
    this.state.update((state) => ({ ...state, orders: upsert(state.orders, mapOrder(item)) }));
  }
}

function supplierRequest(draft: SupplierDraft, existing?: Supplier): SupplierRequest {
  return {
    ...draft, licence: existing?.license ?? '', bankAccount: existing?.bankAccount ?? '',
    status: existing?.status ?? 'active', catalogMedicineIds: draft.catalog ?? existing?.catalog ?? []
  };
}

function mapSupplier(dto: SupplierDto): Supplier {
  return {
    ...dto, license: dto.licence, terms: dto.terms as PaymentTerms,
    paymentMethod: dto.paymentMethod as PaymentMethod, status: dto.status as SupplierStatus,
    catalog: dto.catalog.map((item) => item.medicineId)
  };
}

function mapOrder(dto: PurchaseOrderDto): PurchaseOrder {
  return { ...dto, status: dto.status as PoStatus, createdBy: dto.createdByName };
}

function mapReceipt(dto: GoodsReceiptDto): GoodsReceipt {
  return {
    ...dto, poId: dto.purchaseOrderId, receivedBy: dto.receivedByName,
    lines: dto.lines.map((line) => ({ ...line, mfgDate: line.mfgDate ?? '', qty: line.quantity }))
  };
}

function mapReturn(dto: PurchaseReturnDto): PurchaseReturn {
  return { ...dto, qty: dto.quantity, reason: dto.reason as ReturnReason, status: dto.status as ReturnStatus };
}
