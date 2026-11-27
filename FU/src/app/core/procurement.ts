import { Injectable, computed, inject, signal } from '@angular/core';
import { AuditStore } from './audit';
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

export type ReturnStatus = 'pending' | 'credited';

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

const SUPPLIER_PROFILES: Supplier[] = [
  {
    id: 'sup-01',
    name: 'EPSA',
    contactPerson: 'Meseret Alemu',
    phone: '+251 91 122 4410',
    email: 'orders@epsa.gov.et',
    address: 'Addis Ababa, Kality warehouse zone',
    tin: '0004821371',
    license: 'EFDA-WH-00841',
    terms: 'Net 30',
    creditLimit: 250000,
    creditUsed: 84200,
    paymentMethod: 'Bank transfer',
    bankAccount: 'CBE 1000 2341 8890',
    status: 'active',
    leadTimeDays: 5,
    onTimeRate: 96,
    catalog: ['med-01', 'med-03', 'med-07', 'med-14'],
    notes: 'Government supply agency. Collect delivery note before unloading.'
  },
  {
    id: 'sup-02',
    name: 'Surgipharm',
    contactPerson: 'Yonas Bekele',
    phone: '+251 91 184 5527',
    email: 'sales@surgipharm.et',
    address: 'Addis Ababa, Bole sub-city, Woreda 03',
    tin: '0011930442',
    license: 'EFDA-WH-01277',
    terms: 'Net 30',
    creditLimit: 180000,
    creditUsed: 59400,
    paymentMethod: 'Bank transfer',
    bankAccount: 'Awash 0130 4471 2210',
    status: 'active',
    leadTimeDays: 7,
    onTimeRate: 92,
    catalog: ['med-02', 'med-04', 'med-09', 'med-13'],
    notes: 'Cold-chain items ship Tuesday and Thursday only.'
  },
  {
    id: 'sup-03',
    name: 'AMCE',
    contactPerson: 'Selam Girma',
    phone: '+251 92 770 1183',
    email: 'procurement@amce-plc.com',
    address: 'Adama, Industrial Park block C',
    tin: '0027741095',
    license: 'EFDA-WH-00934',
    terms: 'Net 45',
    creditLimit: 120000,
    creditUsed: 38640,
    paymentMethod: 'Cheque',
    bankAccount: 'Dashen 0042 8110 7734',
    status: 'active',
    leadTimeDays: 9,
    onTimeRate: 88,
    catalog: ['med-05', 'med-12'],
    notes: 'Injection orders require cold-chain vehicle confirmation.'
  },
  {
    id: 'sup-04',
    name: 'Kilimanjaro Pharma',
    contactPerson: 'Daniel Mwangi',
    phone: '+255 754 220 118',
    email: 'exports@kilimanjaropharma.co.tz',
    address: 'Dar es Salaam, Nyerere road',
    tin: '0031198477',
    license: 'EFDA-IMP-00218',
    terms: 'Net 15',
    creditLimit: 95000,
    creditUsed: 18480,
    paymentMethod: 'Bank transfer',
    bankAccount: 'NMB 2044 8891 3300',
    status: 'active',
    leadTimeDays: 8,
    onTimeRate: 90,
    catalog: ['med-06', 'med-10'],
    notes: 'Imported stock. Confirm customs paperwork on every delivery.'
  },
  {
    id: 'sup-05',
    name: 'Cadila Pharma',
    contactPerson: 'Priya Nair',
    phone: '+251 93 441 6620',
    email: 'orders@cadilapharma.com',
    address: 'Addis Ababa, Gerji import depot',
    tin: '0045512298',
    license: 'EFDA-IMP-00406',
    terms: 'Advance payment',
    creditLimit: 0,
    creditUsed: 0,
    paymentMethod: 'Telebirr',
    bankAccount: 'Telebirr merchant 558022',
    status: 'on-hold',
    leadTimeDays: 10,
    onTimeRate: 79,
    catalog: ['med-08', 'med-11'],
    notes: 'On hold pending licence renewal — pay in advance until cleared.'
  }
];

const line = (
  id: string,
  medicineId: string,
  orderedQty: number,
  unitCost: number,
  receivedQty = 0
): PurchaseOrderLine => ({ id, medicineId, orderedQty, receivedQty, unitCost });

const PURCHASE_ORDERS: PurchaseOrder[] = [
  {
    id: 'po-01',
    number: 'PO-2026-1046',
    supplierId: 'sup-01',
    status: 'draft',
    createdAt: isoDaysFromNow(-1),
    expectedAt: isoDaysFromNow(8),
    createdBy: 'Yitayew A.',
    lines: [line('pol-01-1', 'med-03', 600, 1.1)],
    note: 'Hold until the Panadol forecast is confirmed.'
  },
  {
    id: 'po-02',
    number: 'PO-2026-1045',
    supplierId: 'sup-02',
    status: 'sent',
    createdAt: isoDaysFromNow(-2),
    expectedAt: isoDaysFromNow(5),
    createdBy: 'Yitayew A.',
    lines: [
      line('pol-02-1', 'med-02', 304, 12.5),
      line('pol-02-2', 'med-04', 1072, 1.8),
      line('pol-02-3', 'med-09', 425, 6.4)
    ],
    note: 'Weekly replenishment for antibiotics and analgesia.'
  },
  {
    id: 'po-03',
    number: 'PO-2026-1044',
    supplierId: 'sup-04',
    status: 'sent',
    createdAt: isoDaysFromNow(-3),
    expectedAt: isoDaysFromNow(6),
    createdBy: 'Hanna T.',
    lines: [
      line('pol-03-1', 'med-06', 600, 3.1),
      line('pol-03-2', 'med-10', 92, 145)
    ],
    note: 'Confirm cold-chain vehicle for the Ventolin line.'
  },
  {
    id: 'po-04',
    number: 'PO-2026-1043',
    supplierId: 'sup-03',
    status: 'partial',
    createdAt: isoDaysFromNow(-6),
    expectedAt: isoDaysFromNow(2),
    createdBy: 'Yitayew A.',
    lines: [line('pol-04-1', 'med-12', 206, 28.5, 100)],
    note: 'Second half of the Ceftriaxone order still outstanding.'
  },
  {
    id: 'po-05',
    number: 'PO-2026-1042',
    supplierId: 'sup-01',
    status: 'received',
    createdAt: isoDaysFromNow(-12),
    expectedAt: isoDaysFromNow(-4),
    createdBy: 'Selam G.',
    lines: [
      line('pol-05-1', 'med-01', 480, 4.2, 480),
      line('pol-05-2', 'med-03', 700, 1.1, 700),
      line('pol-05-3', 'med-07', 210, 18.75, 210)
    ],
    note: ''
  },
  {
    id: 'po-06',
    number: 'PO-2026-1041',
    supplierId: 'sup-05',
    status: 'received',
    createdAt: isoDaysFromNow(-18),
    expectedAt: isoDaysFromNow(-10),
    createdBy: 'Hanna T.',
    lines: [line('pol-06-1', 'med-08', 520, 2.2, 520)],
    note: 'Paid in advance, licence renewal still pending.'
  }
];

const GOODS_RECEIPTS: GoodsReceipt[] = [
  {
    id: 'grn-01',
    number: 'GRN-2026-0034',
    poId: 'po-05',
    supplierId: 'sup-01',
    receivedAt: isoDaysFromNow(-4),
    receivedBy: 'Hanna T.',
    lines: [
      {
        medicineId: 'med-01',
        batchNo: 'AMX-2409',
        mfgDate: isoDaysFromNow(-420),
        expiry: isoDaysFromNow(8),
        qty: 480,
        unitCost: 4.2,
        shelf: 'A-01 · Rack 2'
      },
      {
        medicineId: 'med-03',
        batchNo: 'PCM-2504',
        mfgDate: isoDaysFromNow(-260),
        expiry: isoDaysFromNow(41),
        qty: 700,
        unitCost: 1.1,
        shelf: 'B-01 · Rack 1'
      },
      {
        medicineId: 'med-07',
        batchNo: 'COA-2502',
        mfgDate: isoDaysFromNow(-210),
        expiry: isoDaysFromNow(88),
        qty: 210,
        unitCost: 18.75,
        shelf: 'C-03 · Rack 2'
      }
    ],
    note: 'All lines verified against PO. No discrepancies.'
  },
  {
    id: 'grn-02',
    number: 'GRN-2026-0033',
    poId: 'po-06',
    supplierId: 'sup-05',
    receivedAt: isoDaysFromNow(-10),
    receivedBy: 'Yitayew A.',
    lines: [
      {
        medicineId: 'med-08',
        batchNo: 'CET-2504',
        mfgDate: isoDaysFromNow(-320),
        expiry: isoDaysFromNow(304),
        qty: 520,
        unitCost: 2.2,
        shelf: 'D-02 · Rack 1'
      }
    ],
    note: 'Advance payment reference TT-88214.'
  },
  {
    id: 'grn-03',
    number: 'GRN-2026-0032',
    poId: 'po-04',
    supplierId: 'sup-03',
    receivedAt: isoDaysFromNow(-3),
    receivedBy: 'Hanna T.',
    lines: [
      {
        medicineId: 'med-12',
        batchNo: 'CEF-2505',
        mfgDate: isoDaysFromNow(-90),
        expiry: isoDaysFromNow(122),
        qty: 100,
        unitCost: 28.5,
        shelf: 'E-01 · Cold chain'
      }
    ],
    note: 'Partial delivery — remaining 106 units promised next week.'
  },
  {
    id: 'grn-04',
    number: 'GRN-2026-0031',
    poId: null,
    supplierId: 'sup-04',
    receivedAt: isoDaysFromNow(-7),
    receivedBy: 'Selam G.',
    lines: [
      {
        medicineId: 'med-10',
        batchNo: 'SAL-2504',
        mfgDate: isoDaysFromNow(-240),
        expiry: isoDaysFromNow(243),
        qty: 58,
        unitCost: 145,
        shelf: 'E-02 · Rack 1'
      }
    ],
    note: 'Emergency purchase without a PO.'
  }
];

const PURCHASE_RETURNS: PurchaseReturn[] = [
  {
    id: 'prt-01',
    number: 'PRT-2026-0014',
    supplierId: 'sup-02',
    medicineId: 'med-02',
    batchId: 'bat-04',
    batchNo: 'AZI-2410',
    qty: 24,
    unitValue: 12.5,
    reason: 'Short expiry',
    status: 'pending',
    creditNote: 'CN-4471',
    createdAt: isoDaysFromNow(-5),
    note: 'Batch arrives with under 90 days shelf life.'
  },
  {
    id: 'prt-02',
    number: 'PRT-2026-0013',
    supplierId: 'sup-03',
    medicineId: 'med-12',
    batchId: 'bat-13',
    batchNo: 'CEF-2409',
    qty: 6,
    unitValue: 28.5,
    reason: 'Damaged in transit',
    status: 'credited',
    creditNote: 'CN-4468',
    createdAt: isoDaysFromNow(-11),
    note: 'Vials cracked on arrival, photographed at intake.'
  },
  {
    id: 'prt-03',
    number: 'PRT-2026-0012',
    supplierId: 'sup-01',
    medicineId: 'med-01',
    batchId: 'bat-01',
    batchNo: 'AMX-2409',
    qty: 8,
    unitValue: 4.2,
    reason: 'Wrong item',
    status: 'credited',
    creditNote: 'CN-4462',
    createdAt: isoDaysFromNow(-16),
    note: 'Delivered 250 mg cartons instead of 500 mg.'
  }
];

function todayIso(): string {
  return isoDaysFromNow(0);
}@Injectable({ providedIn: 'root' })
export class ProcurementStore {
  private nextSupplierId = 6;
  private nextPoId = 7;
  private nextPoNumber = 1047;
  private nextGrnId = 5;
  private nextGrnNumber = 35;
  private nextReturnId = 4;
  private nextReturnNumber = 15;

  readonly suppliers = signal<Supplier[]>(SUPPLIER_PROFILES);
  readonly orders = signal<PurchaseOrder[]>(PURCHASE_ORDERS);
  readonly receipts = signal<GoodsReceipt[]>(GOODS_RECEIPTS);
  readonly returns = signal<PurchaseReturn[]>(PURCHASE_RETURNS);
  private readonly audit = inject(AuditStore);

  constructor(private readonly inventory: InventoryStore) {}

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
    return supplier.catalog
      .map((id) => this.inventory.medicineById(id))
      .filter((medicine): medicine is Medicine => !!medicine);
  }

  batchesForSupplier(supplierId: string): Batch[] {
    const supplier = this.supplierById(supplierId);
    if (!supplier) return [];

    return this.inventory
      .batches()
      .filter((batch) => {
        const medicine = this.inventory.medicineById(batch.medicineId);
        return !!medicine && medicine.supplier === supplier.name && batch.qty > 0;
      })
      .sort((a, b) => a.expiry.localeCompare(b.expiry));
  }

  addSupplier(draft: SupplierDraft): Supplier {
    const supplier: Supplier = {
      id: `sup-${`${this.nextSupplierId++}`.padStart(2, '0')}`,
      name: draft.name.trim(),
      contactPerson: draft.contactPerson.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim(),
      address: draft.address.trim(),
      tin: draft.tin.trim() || '—',
      license: 'Pending EFDA check',
      terms: draft.terms,
      creditLimit: Math.max(draft.creditLimit, 0),
      creditUsed: 0,
      paymentMethod: draft.paymentMethod,
      bankAccount: 'Not provided',
      status: 'active',
      leadTimeDays: Math.max(draft.leadTimeDays, 0),
      onTimeRate: 0,
      catalog: [],
      notes: draft.notes.trim()
    };

    this.suppliers.update((suppliers) => [...suppliers, supplier]);
    this.audit.log({
      action: 'Supplier added',
      entity: supplier.name,
      detail: `${supplier.terms} terms, ${supplier.leadTimeDays}-day lead time, Br ${supplier.creditLimit.toFixed(2)} credit limit.`,
      category: 'finance',
      reference: supplier.id.toUpperCase()
    });
    return supplier;
  }

  updateSupplier(supplierId: string, draft: SupplierDraft): Supplier | undefined {
    const existing = this.supplierById(supplierId);
    if (
      !existing ||
      !draft.name.trim() ||
      !draft.contactPerson.trim() ||
      !draft.phone.trim()
    ) {
      return undefined;
    }

    const name = draft.name.trim();
    const duplicate = this.supplierByName(name);
    if (duplicate && duplicate.id !== existing.id) return undefined;

    if (name !== existing.name) {
      this.inventory.renameSupplier(existing.name, name);
    }

    const supplier: Supplier = {
      ...existing,
      name,
      contactPerson: draft.contactPerson.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim(),
      address: draft.address.trim(),
      tin: draft.tin.trim() || '—',
      terms: draft.terms,
      creditLimit: Math.max(Math.round(draft.creditLimit), 0),
      paymentMethod: draft.paymentMethod,
      leadTimeDays: Math.max(Math.round(draft.leadTimeDays), 0),
      notes: draft.notes.trim()
    };

    this.suppliers.update((suppliers) =>
      suppliers.map((item) => (item.id === supplier.id ? supplier : item))
    );
    this.audit.log({
      action: 'Supplier updated',
      entity: supplier.name,
      detail: `${supplier.terms} terms, ${supplier.leadTimeDays}-day lead time, Br ${supplier.creditLimit.toFixed(2)} credit limit${name !== existing.name ? `; renamed from ${existing.name}` : ''}.`,
      category: 'finance',
      reference: supplier.id.toUpperCase()
    });
    return supplier;
  }

  cancelOrder(orderId: string, reason = ''): PurchaseOrder | undefined {
    const order = this.orderById(orderId);
    if (!order || order.status === 'received' || order.status === 'cancelled') {
      return undefined;
    }

    this.orders.update((orders) =>
      orders.map((item) =>
        item.id === order.id
          ? {
              ...item,
              status: 'cancelled',
              cancelledAt: new Date().toISOString(),
              cancelReason: reason.trim()
            }
          : item
      )
    );
    this.audit.log({
      action: 'Purchase order cancelled',
      entity: order.number,
      detail: `${this.supplierById(order.supplierId)?.name ?? 'Supplier'} order cancelled with ${
        this.outstandingUnits(order)
      } units outstanding${reason.trim() ? ` — ${reason.trim()}` : ''}.`,
      category: 'finance',
      severity: 'warning',
      reference: order.number
    });
    return this.orderById(order.id);
  }

  cancelBlockReason(order: PurchaseOrder): string | null {
    if (order.status === 'cancelled') return 'Order is already cancelled.';
    if (order.status === 'received') {
      return 'Every line has been received — reverse the stock instead of cancelling.';
    }
    return null;
  }

  toggleSupplierHold(supplierId: string): void {
    const supplier = this.supplierById(supplierId);
    if (!supplier) return;
    const nextStatus = supplier.status === 'active' ? 'on-hold' : 'active';
    this.suppliers.update((suppliers) =>
      suppliers.map((item) =>
        item.id === supplierId ? { ...item, status: nextStatus } : item
      )
    );
    this.audit.log({
      action: nextStatus === 'on-hold' ? 'Supplier put on hold' : 'Supplier reactivated',
      entity: supplier.name,
      detail:
        nextStatus === 'on-hold'
          ? 'Purchasing paused — new orders cannot be raised until the hold is lifted.'
          : 'Purchasing resumed after the hold was lifted.',
      category: 'finance',
      severity: nextStatus === 'on-hold' ? 'warning' : 'info',
      reference: supplierId.toUpperCase()
    });
  }

  createFromReorder(items: { medicine: Medicine; suggestedQty: number }[]): PurchaseOrder[] {
    const groups = new Map<string, PurchaseOrderLine[]>();

    for (const item of items) {
      if (item.suggestedQty <= 0) continue;
      const supplier = this.supplierByName(item.medicine.supplier);
      if (!supplier) continue;

      const group = groups.get(supplier.id) ?? [];
      group.push({
        id: `pol-${this.nextPoId}-${group.length + 1}`,
        medicineId: item.medicine.id,
        orderedQty: item.suggestedQty,
        receivedQty: 0,
        unitCost: item.medicine.unitPrice
      });
      groups.set(supplier.id, group);
    }

    const created: PurchaseOrder[] = [];
    groups.forEach((lines, supplierId) => {
      const supplier = this.supplierById(supplierId);
      if (!supplier) return;
      created.push(this.insertOrder(supplierId, supplier.leadTimeDays + 2, lines, 'Auto-generated from the reorder plan.'));
    });

    return created;
  }

  createPo(draft: PoDraft): PurchaseOrder | undefined {
    const supplier = this.supplierById(draft.supplierId);
    if (!supplier || draft.lines.length === 0) return undefined;

    const lines: PurchaseOrderLine[] = draft.lines
      .filter((item) => this.inventory.medicineById(item.medicineId) && item.orderedQty > 0)
      .map((item, index) => ({
        id: `pol-${this.nextPoId}-${index + 1}`,
        medicineId: item.medicineId,
        orderedQty: item.orderedQty,
        receivedQty: 0,
        unitCost: item.unitCost > 0 ? item.unitCost : 0
      }));

    if (lines.length === 0) return undefined;

    return this.insertOrder(
      supplier.id,
      Math.max(daysUntil(draft.expectedAt), 0),
      lines,
      draft.note.trim()
    );
  }

  receiveDelivery(draft: ReceiptDraft): GoodsReceipt | undefined {
    const validLines = draft.lines.filter(
      (item) =>
        this.inventory.medicineById(item.medicineId) &&
        item.qty > 0 &&
        item.unitCost >= 0 &&
        item.batchNo.trim().length > 0 &&
        !!item.expiry &&
        daysUntil(item.expiry) >= 0
    );

    if (validLines.length === 0) return undefined;

    const order = draft.poId ? this.orderById(draft.poId) : undefined;
    const supplierId =
      order?.supplierId ?? this.supplierForMedicine(validLines[0].medicineId);

    if (!supplierId) return undefined;

    for (const item of validLines) {
      this.inventory.addBatch({
        medicineId: item.medicineId,
        batchNo: item.batchNo,
        expiry: item.expiry,
        qty: item.qty,
        location: item.shelf
      });
    }

    if (order) {
      const receivedByMedicine = new Map<string, number>();
      for (const item of validLines) {
        receivedByMedicine.set(
          item.medicineId,
          (receivedByMedicine.get(item.medicineId) ?? 0) + item.qty
        );
      }

      this.orders.update((orders) =>
        orders.map((entry) => {
          if (entry.id !== order.id) return entry;

          const lines = entry.lines.map((poLine) => {
            const added = receivedByMedicine.get(poLine.medicineId) ?? 0;
            return {
              ...poLine,
              receivedQty: Math.min(
                poLine.orderedQty,
                poLine.receivedQty + added
              )
            };
          });

          const complete = lines.every((poLine) => poLine.receivedQty >= poLine.orderedQty);
          const started = lines.some((poLine) => poLine.receivedQty > 0);

          return {
            ...entry,
            lines,
            status: complete ? 'received' : started ? 'partial' : entry.status
          };
        })
      );
    }

    const receipt: GoodsReceipt = {
      id: `grn-${`${this.nextGrnId++}`.padStart(2, '0')}`,
      number: `GRN-2026-${`${this.nextGrnNumber++}`.padStart(4, '0')}`,
      poId: order?.id ?? null,
      supplierId,
      receivedAt: draft.receivedAt || todayIso(),
      receivedBy: 'Yitayew A.',
      lines: validLines,
      note: draft.note.trim()
    };

    this.receipts.update((receipts) => [receipt, ...receipts]);
    this.audit.log({
      action: 'Goods received',
      entity: receipt.number,
      detail: `${this.supplierById(supplierId)?.name ?? 'Supplier'} delivered ${validLines.length} line${
        validLines.length === 1 ? '' : 's'
      } (${this.receiptUnits(receipt)} units, Br ${this.receiptTotal(receipt).toFixed(2)})${
        order ? ` against ${order.number}` : ''
      }.`,
      category: 'finance',
      severity: 'info',
      reference: receipt.number
    });
    return receipt;
  }

  logReturn(draft: ReturnDraft): PurchaseReturn | undefined {
    const batch = this.inventory.batches().find((item) => item.id === draft.batchId);
    if (!batch || draft.qty <= 0 || draft.qty > batch.qty) return undefined;

    const medicine = this.inventory.medicineById(batch.medicineId);
    if (!medicine) return undefined;

    if (!this.inventory.deductBatch(draft.batchId, draft.qty)) return undefined;

    const record: PurchaseReturn = {
      id: `prt-${`${this.nextReturnId++}`.padStart(2, '0')}`,
      number: `PRT-2026-${`${this.nextReturnNumber++}`.padStart(4, '0')}`,
      supplierId: this.supplierByName(medicine.supplier)?.id ?? draft.supplierId,
      medicineId: medicine.id,
      batchId: batch.id,
      batchNo: batch.batchNo,
      qty: draft.qty,
      unitValue: medicine.unitPrice,
      reason: draft.reason,
      status: 'pending',
      creditNote: draft.creditNote.trim() || `CN-${4471 + this.nextReturnId}`,
      createdAt: todayIso(),
      note: draft.note.trim()
    };

    this.returns.update((returns) => [record, ...returns]);
    this.audit.log({
      action: 'Purchase return logged',
      entity: record.number,
      detail: `${medicine.brand} ${medicine.strength} — ${record.qty} units of batch ${
        record.batchNo
      } returned for ${record.reason.toLowerCase()} (Br ${this.returnTotal(record).toFixed(2)}), credit note ${record.creditNote}.`,
      category: 'finance',
      severity: 'warning',
      reference: record.number
    });
    return record;
  }

  markCredited(returnId: string): void {
    const record = this.returns().find((item) => item.id === returnId);
    if (!record || record.status === 'credited') return;
    this.returns.update((returns) =>
      returns.map((item) =>
        item.id === returnId ? { ...item, status: 'credited' } : item
      )
    );
    this.audit.log({
      action: 'Supplier credit received',
      entity: record.number,
      detail: `Credit note ${record.creditNote} for ${record.qty} units of ${record.batchNo} marked as credited.`,
      category: 'finance',
      reference: record.creditNote
    });
  }

  private supplierForMedicine(medicineId: string): string | undefined {
    const medicine = this.inventory.medicineById(medicineId);
    if (!medicine) return undefined;
    return this.supplierByName(medicine.supplier)?.id;
  }

  private insertOrder(
    supplierId: string,
    leadDays: number,
    lines: PurchaseOrderLine[],
    note: string
  ): PurchaseOrder {
    const id = `po-${`${this.nextPoId++}`.padStart(2, '0')}`;
    const order: PurchaseOrder = {
      id,
      number: `PO-2026-${this.nextPoNumber++}`,
      supplierId,
      status: 'sent',
      createdAt: todayIso(),
      expectedAt: isoDaysFromNow(Math.max(leadDays, 1)),
      createdBy: 'Yitayew A.',
      lines: lines.map((item, index) => ({ ...item, id: `pol-${id.slice(3)}-${index + 1}` })),
      note
    };

    this.orders.update((orders) => [order, ...orders]);
    const units = order.lines.reduce((total, line) => total + line.orderedQty, 0);
    const value = order.lines.reduce(
      (total, line) => total + line.orderedQty * line.unitCost,
      0
    );
    this.audit.log({
      action: 'Purchase order raised',
      entity: order.number,
      detail: `${this.supplierById(supplierId)?.name ?? 'Supplier'} — ${order.lines.length} line${
        order.lines.length === 1 ? '' : 's'
      }, ${units} units, Br ${value.toFixed(2)}, expected ${order.expectedAt}.`,
      category: 'finance',
      reference: order.number
    });
    return order;
  }
}
