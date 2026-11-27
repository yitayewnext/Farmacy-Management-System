import { Injectable, computed, inject, signal } from '@angular/core';
import { AuditStore } from './audit';
import {
  Batch,
  InventoryStore,
  Medicine,
  daysUntil,
  formatDate,
  isoDaysFromNow,
  loggedAt
} from './inventory';

export type BranchKind = 'warehouse' | 'branch';

export type BranchState = 'active' | 'opening-soon' | 'paused';

export type TransferStatus = 'Requested' | 'Approved' | 'In transit' | 'Received' | 'Declined';

export type RequisitionStatus = 'Pending' | 'Approved' | 'Fulfilled' | 'Rejected';

export type RequisitionUrgency = 'Routine' | 'Urgent';

export interface Branch {
  id: string;
  code: string;
  name: string;
  kind: BranchKind;
  state: BranchState;
  city: string;
  manager: string;
  phone: string;
  address: string;
  hours: string;
  licenceNo: string;
  licenceExpiry: string;
  openedOn: string;
}

export interface BranchDraft {
  name: string;
  code: string;
  city: string;
  manager: string;
  phone: string;
  address: string;
  hours: string;
  licenceNo: string;
  licenceExpiry: string;
  state: BranchState;
}

export interface BatchIdentity {
  batchNo: string;
  expiry: string;
  qty: number;
}

export interface BranchStockLine {
  medicineId: string;
  onHand: number;
  reorderMin: number;
  shelf: string;
  batches: BatchIdentity[];
}

interface BranchStockSeed {
  medicineId: string;
  onHand: number;
  reorderMin: number;
  shelf: string;
}

export interface TransferLine {
  medicineId: string;
  qty: number;
  /** Batch allocations captured at dispatch so expiry survives the handover. */
  batches?: BatchIdentity[];
}

export interface StockTransfer {
  id: string;
  fromId: string;
  toId: string;
  status: TransferStatus;
  lines: TransferLine[];
  requestedBy: string;
  approvedBy?: string;
  carrier: string;
  note: string;
  createdAt: string;
  approvedAt?: string;
  dispatchedAt?: string;
  receivedAt?: string;
  declinedReason?: string;
  requisitionId?: string;
}

export interface Requisition {
  id: string;
  branchId: string;
  status: RequisitionStatus;
  lines: TransferLine[];
  requestedBy: string;
  urgency: RequisitionUrgency;
  note: string;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  reason?: string;
  fulfilledTransferId?: string;
}

export interface TransferDraft {
  fromId: string;
  toId: string;
  carrier: string;
  note: string;
  lines: TransferLine[];
}

export interface RequisitionDraft {
  branchId: string;
  urgency: RequisitionUrgency;
  note: string;
  lines: TransferLine[];
}

export interface BranchActionResult {
  ok: boolean;
  message: string;
  branchId?: string;
}

export const TRANSFER_CARRIERS = ['Own van', 'Cold-chain courier', 'Third-party courier'];

export const TRANSFER_STATUSES: TransferStatus[] = [
  'Requested',
  'Approved',
  'In transit',
  'Received',
  'Declined'
];

export const REQUISITION_STATUSES: RequisitionStatus[] = [
  'Pending',
  'Approved',
  'Fulfilled',
  'Rejected'
];

const BRANCHES: Branch[] = [
  {
    id: 'br-wh',
    code: 'BWH',
    name: 'Central warehouse',
    kind: 'warehouse',
    state: 'active',
    city: 'Addis Ababa',
    manager: 'Yitayew A.',
    phone: '+251 911 204 550',
    address: 'Megenagna logistics park, Block C',
    hours: '06:00 – 22:00',
    licenceNo: 'EFDA-WH-1042',
    licenceExpiry: isoDaysFromNow(310),
    openedOn: isoDaysFromNow(-1240)
  },
  {
    id: 'br-01',
    code: 'BR-01',
    name: 'Bole branch',
    kind: 'branch',
    state: 'active',
    city: 'Addis Ababa',
    manager: 'Hanna T.',
    phone: '+251 911 780 214',
    address: 'Bole Medhanialem, Africa Avenue',
    hours: '07:30 – 21:00',
    licenceNo: 'EFDA-PH-2190',
    licenceExpiry: isoDaysFromNow(168),
    openedOn: isoDaysFromNow(-880)
  },
  {
    id: 'br-02',
    code: 'BR-02',
    name: 'Piassa branch',
    kind: 'branch',
    state: 'active',
    city: 'Addis Ababa',
    manager: 'Selam G.',
    phone: '+251 912 336 908',
    address: 'Piassa, Churchill Road',
    hours: '07:30 – 21:00',
    licenceNo: 'EFDA-PH-2191',
    licenceExpiry: isoDaysFromNow(54),
    openedOn: isoDaysFromNow(-1105)
  },
  {
    id: 'br-03',
    code: 'BR-03',
    name: 'Adama branch',
    kind: 'branch',
    state: 'active',
    city: 'Adama',
    manager: 'Dawit M.',
    phone: '+251 913 540 172',
    address: 'Franko area, main road',
    hours: '08:00 – 20:30',
    licenceNo: 'EFDA-PH-2284',
    licenceExpiry: isoDaysFromNow(242),
    openedOn: isoDaysFromNow(-540)
  },
  {
    id: 'br-04',
    code: 'BR-04',
    name: 'Hawassa branch',
    kind: 'branch',
    state: 'opening-soon',
    city: 'Hawassa',
    manager: 'Meron K.',
    phone: '+251 916 118 405',
    address: 'Tabor sub-city, lake road',
    hours: 'To be confirmed',
    licenceNo: 'EFDA-PH-2417',
    licenceExpiry: isoDaysFromNow(360),
    openedOn: isoDaysFromNow(-20)
  }
];

const BRANCH_STOCK: Record<string, BranchStockSeed[]> = {
  'br-01': [
    { medicineId: 'med-03', onHand: 320, reorderMin: 200, shelf: 'Front counter · A1' },
    { medicineId: 'med-14', onHand: 260, reorderMin: 150, shelf: 'Front counter · A3' },
    { medicineId: 'med-05', onHand: 140, reorderMin: 120, shelf: 'Dispensary · C1' },
    { medicineId: 'med-11', onHand: 110, reorderMin: 100, shelf: 'Shelf · F2' },
    { medicineId: 'med-01', onHand: 90, reorderMin: 100, shelf: 'Dispensary · B1' },
    { medicineId: 'med-08', onHand: 60, reorderMin: 80, shelf: 'Shelf · D2' },
    { medicineId: 'med-02', onHand: 30, reorderMin: 40, shelf: 'Dispensary · B2' },
    { medicineId: 'med-10', onHand: 18, reorderMin: 20, shelf: 'Fridge · E1' }
  ],
  'br-02': [
    { medicineId: 'med-08', onHand: 150, reorderMin: 80, shelf: 'Shelf · D2' },
    { medicineId: 'med-01', onHand: 140, reorderMin: 100, shelf: 'Dispensary · B1' },
    { medicineId: 'med-13', onHand: 80, reorderMin: 60, shelf: 'Shelf · B3' },
    { medicineId: 'med-04', onHand: 70, reorderMin: 90, shelf: 'Shelf · B2' },
    { medicineId: 'med-07', onHand: 45, reorderMin: 40, shelf: 'Dispensary · C3' },
    { medicineId: 'med-03', onHand: 180, reorderMin: 200, shelf: 'Front counter · A1' },
    { medicineId: 'med-14', onHand: 120, reorderMin: 150, shelf: 'Front counter · A3' }
  ],
  'br-03': [
    { medicineId: 'med-03', onHand: 260, reorderMin: 200, shelf: 'Front counter · A1' },
    { medicineId: 'med-05', onHand: 150, reorderMin: 120, shelf: 'Dispensary · C1' },
    { medicineId: 'med-11', onHand: 140, reorderMin: 100, shelf: 'Shelf · F2' },
    { medicineId: 'med-02', onHand: 60, reorderMin: 40, shelf: 'Dispensary · B2' },
    { medicineId: 'med-14', onHand: 90, reorderMin: 150, shelf: 'Front counter · A3' },
    { medicineId: 'med-07', onHand: 30, reorderMin: 40, shelf: 'Dispensary · C3' },
    { medicineId: 'med-09', onHand: 22, reorderMin: 40, shelf: 'Shelf · D1' }
  ],
  'br-04': []
};

const TRANSFERS: StockTransfer[] = [
  {
    id: 'TR-2026-0413',
    fromId: 'br-wh',
    toId: 'br-01',
    status: 'In transit',
    lines: [
      { medicineId: 'med-03', qty: 240 },
      { medicineId: 'med-08', qty: 120 }
    ],
    requestedBy: 'Hanna T.',
    approvedBy: 'Yitayew A.',
    carrier: 'Own van',
    note: 'Weekend replenishment for the Bole front counter.',
    createdAt: loggedAt(2),
    approvedAt: loggedAt(1),
    dispatchedAt: loggedAt(0)
  },
  {
    id: 'TR-2026-0412',
    fromId: 'br-wh',
    toId: 'br-02',
    status: 'Approved',
    lines: [
      { medicineId: 'med-01', qty: 120 },
      { medicineId: 'med-14', qty: 300 }
    ],
    requestedBy: 'Selam G.',
    approvedBy: 'Yitayew A.',
    carrier: 'Own van',
    note: 'Replenish amoxicillin ahead of the weekend clinic rush.',
    createdAt: loggedAt(1),
    approvedAt: loggedAt(0)
  },
  {
    id: 'TR-2026-0411',
    fromId: 'br-wh',
    toId: 'br-03',
    status: 'Requested',
    lines: [
      { medicineId: 'med-04', qty: 150 },
      { medicineId: 'med-09', qty: 60 }
    ],
    requestedBy: 'Dawit M.',
    carrier: 'Third-party courier',
    note: 'Ibuprofen and omeprazole running thin in Adama.',
    createdAt: loggedAt(0)
  },
  {
    id: 'TR-2026-0410',
    fromId: 'br-01',
    toId: 'br-02',
    status: 'Approved',
    lines: [{ medicineId: 'med-10', qty: 12 }],
    requestedBy: 'Selam G.',
    approvedBy: 'Yitayew A.',
    carrier: 'Own van',
    note: 'Inhaler loan between branches until Piassa replenishment lands.',
    createdAt: loggedAt(3),
    approvedAt: loggedAt(3)
  },
  {
    id: 'TR-2026-0409',
    fromId: 'br-wh',
    toId: 'br-03',
    status: 'Received',
    lines: [
      { medicineId: 'med-05', qty: 200 },
      { medicineId: 'med-07', qty: 60 }
    ],
    requestedBy: 'Dawit M.',
    approvedBy: 'Yitayew A.',
    carrier: 'Own van',
    note: 'Monthly chronic-care allocation.',
    createdAt: loggedAt(6),
    approvedAt: loggedAt(5),
    dispatchedAt: loggedAt(4),
    receivedAt: loggedAt(4),
    requisitionId: 'RQ-2026-0186'
  },
  {
    id: 'TR-2026-0408',
    fromId: 'br-01',
    toId: 'br-02',
    status: 'Declined',
    lines: [{ medicineId: 'med-15', qty: 6 }],
    requestedBy: 'Selam G.',
    carrier: 'Own van',
    note: 'Morphine top-up for post-operative patients.',
    createdAt: loggedAt(7),
    declinedReason: 'Controlled stock moves require head-office sign-off and a witnessed handover.'
  },
  {
    id: 'TR-2026-0407',
    fromId: 'br-wh',
    toId: 'br-01',
    status: 'Received',
    lines: [
      { medicineId: 'med-09', qty: 90 },
      { medicineId: 'med-11', qty: 200 }
    ],
    requestedBy: 'Hanna T.',
    approvedBy: 'Yitayew A.',
    carrier: 'Own van',
    note: 'Fulfils RQ-2026-0185.',
    createdAt: loggedAt(10),
    approvedAt: loggedAt(9),
    dispatchedAt: loggedAt(9),
    receivedAt: loggedAt(8),
    requisitionId: 'RQ-2026-0185'
  }
];

const REQUISITIONS: Requisition[] = [
  {
    id: 'RQ-2026-0189',
    branchId: 'br-01',
    status: 'Pending',
    lines: [
      { medicineId: 'med-02', qty: 60 },
      { medicineId: 'med-09', qty: 80 }
    ],
    requestedBy: 'Hanna T.',
    urgency: 'Urgent',
    note: 'Azithromycin is down to 30 units at Bole.',
    createdAt: loggedAt(0)
  },
  {
    id: 'RQ-2026-0188',
    branchId: 'br-03',
    status: 'Pending',
    lines: [
      { medicineId: 'med-14', qty: 400 },
      { medicineId: 'med-03', qty: 200 }
    ],
    requestedBy: 'Dawit M.',
    urgency: 'Routine',
    note: 'ORS is below par for the Adama market weeks.',
    createdAt: loggedAt(1)
  },
  {
    id: 'RQ-2026-0187',
    branchId: 'br-02',
    status: 'Approved',
    lines: [
      { medicineId: 'med-04', qty: 100 },
      { medicineId: 'med-01', qty: 80 }
    ],
    requestedBy: 'Selam G.',
    urgency: 'Urgent',
    note: 'Ibuprofen below par; amlodipine still on supplier backorder.',
    createdAt: loggedAt(2),
    decidedBy: 'Yitayew A.',
    decidedAt: loggedAt(1)
  },
  {
    id: 'RQ-2026-0186',
    branchId: 'br-03',
    status: 'Fulfilled',
    lines: [
      { medicineId: 'med-05', qty: 200 },
      { medicineId: 'med-07', qty: 60 }
    ],
    requestedBy: 'Dawit M.',
    urgency: 'Routine',
    note: 'Chronic-care allocation for the month.',
    createdAt: loggedAt(8),
    decidedBy: 'Yitayew A.',
    decidedAt: loggedAt(7),
    fulfilledTransferId: 'TR-2026-0409'
  },
  {
    id: 'RQ-2026-0185',
    branchId: 'br-01',
    status: 'Fulfilled',
    lines: [
      { medicineId: 'med-09', qty: 90 },
      { medicineId: 'med-11', qty: 200 }
    ],
    requestedBy: 'Hanna T.',
    urgency: 'Routine',
    note: 'Omeprazole and vitamin C for the adult clinic.',
    createdAt: loggedAt(12),
    decidedBy: 'Yitayew A.',
    decidedAt: loggedAt(11),
    fulfilledTransferId: 'TR-2026-0407'
  },
  {
    id: 'RQ-2026-0184',
    branchId: 'br-03',
    status: 'Rejected',
    lines: [{ medicineId: 'med-15', qty: 10 }],
    requestedBy: 'Dawit M.',
    urgency: 'Urgent',
    note: 'Morphine for post-operative ward.',
    createdAt: loggedAt(5),
    decidedBy: 'Yitayew A.',
    decidedAt: loggedAt(5),
    reason: 'Narcotic quantities must be requested through the head-office controlled register.'
  }
];

@Injectable({ providedIn: 'root' })
export class BranchesStore {
  private readonly inventory = inject(InventoryStore);
  private readonly audit = inject(AuditStore);

  private nextTransferNo = 414;
  private nextRequisitionNo = 190;
  private nextBranchNo = 5;

  readonly branches = signal<Branch[]>(BRANCHES);
  readonly branchStock = signal<Record<string, BranchStockLine[]>>(this.seedBranchStock());
  readonly transfers = signal<StockTransfer[]>(TRANSFERS);
  readonly requisitions = signal<Requisition[]>(REQUISITIONS);

  readonly warehouse = computed(
    () => this.branches().find((branch) => branch.kind === 'warehouse')
  );

  readonly branchList = computed(() =>
    this.branches().filter((branch) => branch.kind === 'branch')
  );

  readonly activeBranchCount = computed(
    () => this.branchList().filter((branch) => branch.state === 'active').length
  );

  readonly openingSoonCount = computed(
    () => this.branchList().filter((branch) => branch.state === 'opening-soon').length
  );

  readonly networkValue = computed(() => {
    const branchValue = this.branchList().reduce(
      (total, branch) => total + this.stockValueOf(branch.id),
      0
    );
    return this.inventory.stockValue() + branchValue;
  });

  readonly branchValue = computed(() =>
    this.branchList().reduce((total, branch) => total + this.stockValueOf(branch.id), 0)
  );

  readonly inTransitCount = computed(
    () => this.transfers().filter((transfer) => transfer.status === 'In transit').length
  );

  readonly pendingTransferCount = computed(
    () => this.transfers().filter((transfer) => transfer.status === 'Requested').length
  );

  readonly openRequisitionCount = computed(
    () =>
      this.requisitions().filter(
        (requisition) =>
          requisition.status === 'Pending' || requisition.status === 'Approved'
      ).length
  );

  readonly urgentRequisitionCount = computed(
    () =>
      this.requisitions().filter(
        (requisition) =>
          requisition.status === 'Pending' && requisition.urgency === 'Urgent'
      ).length
  );

  readonly lowStockCount = computed(
    () =>
      this.branchList().reduce(
        (total, branch) => total + this.lowStockLines(branch.id).length,
        0
      ) + this.inventory.reorderRows().length
  );

  branchById(id: string): Branch | undefined {
    return this.branches().find((branch) => branch.id === id);
  }

  branchName(id: string): string {
    return this.branchById(id)?.name ?? 'Unknown location';
  }

  addBranch(draft: BranchDraft): BranchActionResult {
    const clean = this.cleanDraft(draft);
    if (!this.draftComplete(clean)) {
      return {
        ok: false,
        message:
          'Complete the branch name, code, city, manager, contact, address, hours and licence details.'
      };
    }

    const duplicate = this.branches().find(
      (branch) => branch.code.toLowerCase() === clean.code.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, message: `Code ${clean.code} is already used by ${duplicate.name}.` };
    }

    const branch: Branch = {
      id: `br-${String(this.nextBranchNo++).padStart(2, '0')}`,
      code: clean.code,
      name: clean.name,
      kind: 'branch',
      state: clean.state === 'opening-soon' ? 'opening-soon' : 'active',
      city: clean.city,
      manager: clean.manager,
      phone: clean.phone,
      address: clean.address,
      hours: clean.hours,
      licenceNo: clean.licenceNo,
      licenceExpiry: clean.licenceExpiry,
      openedOn: isoDaysFromNow(0)
    };

    this.branches.update((branches) => [...branches, branch]);
    this.branchStock.update((stock) => ({ ...stock, [branch.id]: [] }));

    this.audit.log({
      action: 'Branch added',
      entity: branch.name,
      detail: `${branch.code} · ${branch.city} · ${branch.hours} · licence ${
        branch.licenceNo
      } expiring ${formatDate(branch.licenceExpiry)}.`,
      category: 'facility',
      severity: 'info',
      reference: branch.code
    });

    return {
      ok: true,
      message: `${branch.name} added — ${branch.code} ${
        branch.state === 'opening-soon' ? 'opening soon' : 'active'
      }.`,
      branchId: branch.id
    };
  }

  updateBranch(id: string, draft: BranchDraft): BranchActionResult {
    const branch = this.branchById(id);
    if (!branch) {
      return { ok: false, message: 'That location no longer exists.' };
    }

    const clean = this.cleanDraft(draft);
    if (!this.draftComplete(clean)) {
      return {
        ok: false,
        message:
          'Complete the branch name, code, city, manager, contact, address, hours and licence details.'
      };
    }

    const duplicate = this.branches().find(
      (item) => item.id !== id && item.code.toLowerCase() === clean.code.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, message: `Code ${clean.code} is already used by ${duplicate.name}.` };
    }

    const changed: string[] = [];
    const compare = (label: string, from: string, to: string): void => {
      if (from !== to) changed.push(label);
    };
    compare('name', branch.name, clean.name);
    compare('code', branch.code, clean.code);
    compare('city', branch.city, clean.city);
    compare('manager', branch.manager, clean.manager);
    compare('phone', branch.phone, clean.phone);
    compare('address', branch.address, clean.address);
    compare('opening hours', branch.hours, clean.hours);
    compare('licence number', branch.licenceNo, clean.licenceNo);
    compare('licence expiry', branch.licenceExpiry, clean.licenceExpiry);

    if (changed.length === 0) {
      return { ok: true, message: `No changes to save for ${branch.name}.`, branchId: branch.id };
    }

    this.branches.update((branches) =>
      branches.map((item) =>
        item.id === id
          ? {
              ...item,
              code: clean.code,
              name: clean.name,
              city: clean.city,
              manager: clean.manager,
              phone: clean.phone,
              address: clean.address,
              hours: clean.hours,
              licenceNo: clean.licenceNo,
              licenceExpiry: clean.licenceExpiry
            }
          : item
      )
    );

    const licenceChanged =
      changed.includes('licence number') || changed.includes('licence expiry');
    this.audit.log({
      action: 'Branch updated',
      entity: branch.name,
      detail: `${branch.code}: ${changed.join(', ')} changed.`,
      category: 'facility',
      severity: licenceChanged ? 'warning' : 'info',
      reference: branch.code
    });

    return {
      ok: true,
      message: `${branch.name} updated — ${changed.join(', ')}.`,
      branchId: branch.id
    };
  }

  setBranchState(id: string, state: BranchState, reason = ''): BranchActionResult {
    const branch = this.branchById(id);
    if (!branch) {
      return { ok: false, message: 'That location no longer exists.' };
    }
    if (branch.kind === 'warehouse') {
      return {
        ok: false,
        message: 'The central warehouse stays online for the branch network.'
      };
    }
    if (branch.state === state) {
      return { ok: false, message: `${branch.name} is already ${this.stateText(state)}.` };
    }

    this.branches.update((branches) =>
      branches.map((item) => (item.id === id ? { ...item, state } : item))
    );

    const note = reason.trim();
    const paused = state === 'paused';
    const action = paused
      ? 'Branch paused'
      : branch.state === 'opening-soon'
        ? 'Branch opened'
        : 'Branch resumed';

    this.audit.log({
      action,
      entity: branch.name,
      detail: paused
        ? `${branch.code} paused${note ? ` — ${note}` : ''}.`
        : `${branch.code} set to ${this.stateText(state)}${note ? ` — ${note}` : ''}.`,
      category: 'facility',
      severity: paused ? 'warning' : 'info',
      reference: branch.code
    });

    return {
      ok: true,
      message: paused
        ? `${branch.name} paused${note ? ` — ${note}` : ''}.`
        : `${branch.name} is now ${this.stateText(state)}.`,
      branchId: branch.id
    };
  }

  private cleanDraft(draft: BranchDraft): BranchDraft {
    return {
      name: draft.name.trim(),
      code: draft.code.trim().toUpperCase(),
      city: draft.city.trim(),
      manager: draft.manager.trim(),
      phone: draft.phone.trim(),
      address: draft.address.trim(),
      hours: draft.hours.trim(),
      licenceNo: draft.licenceNo.trim(),
      licenceExpiry: draft.licenceExpiry ? draft.licenceExpiry.slice(0, 10) : '',
      state: draft.state
    };
  }

  private draftComplete(draft: BranchDraft): boolean {
    return [
      draft.name,
      draft.code,
      draft.city,
      draft.manager,
      draft.phone,
      draft.address,
      draft.hours,
      draft.licenceNo,
      draft.licenceExpiry
    ].every((value) => value.length > 0);
  }

  private stateText(state: BranchState): string {
    if (state === 'opening-soon') return 'opening soon';
    return state;
  }

  medicines(): Medicine[] {
    return this.inventory.medicines();
  }

  medicineById(id: string): Medicine | undefined {
    return this.inventory.medicineById(id);
  }

  isWarehouse(id: string): boolean {
    return this.branchById(id)?.kind === 'warehouse';
  }

  stockLinesFor(branchId: string): BranchStockLine[] {
    if (this.isWarehouse(branchId)) {
      return this.inventory.medicines().map((medicine) => ({
        medicineId: medicine.id,
        onHand: medicine.onHand,
        reorderMin: medicine.reorderMin,
        shelf: medicine.shelf,
        batches: this.inventory
          .batchesFor(medicine.id)
          .filter((batch) => !batch.quarantined)
          .map((batch) => ({ batchNo: batch.batchNo, expiry: batch.expiry, qty: batch.qty }))
      }));
    }
    return this.branchStock()[branchId] ?? [];
  }

  stockValueOf(branchId: string): number {
    if (this.isWarehouse(branchId)) return this.inventory.stockValue();
    return this.stockLinesFor(branchId).reduce((total, line) => {
      const medicine = this.medicineById(line.medicineId);
      return total + line.onHand * (medicine?.costPrice ?? 0);
    }, 0);
  }

  skuCountOf(branchId: string): number {
    return this.stockLinesFor(branchId).filter((line) => line.onHand > 0).length;
  }

  unitCountOf(branchId: string): number {
    if (this.isWarehouse(branchId)) return this.inventory.totalUnits();
    return this.stockLinesFor(branchId).reduce((total, line) => total + line.onHand, 0);
  }

  lowStockLines(branchId: string): BranchStockLine[] {
    return this.stockLinesFor(branchId).filter((line) => line.onHand <= line.reorderMin);
  }

  stockAt(branchId: string, medicineId: string): number {
    return (
      this.stockLinesFor(branchId).find((line) => line.medicineId === medicineId)?.onHand ?? 0
    );
  }

  availableAt(branchId: string, medicineId: string): number {
    if (!this.isWarehouse(branchId)) {
      const line = this.stockLinesFor(branchId).find((item) => item.medicineId === medicineId);
      return (line?.batches ?? [])
        .filter((batch) => daysUntil(batch.expiry) >= 0)
        .reduce((total, batch) => total + batch.qty, 0);
    }
    return this.inventory
      .batches()
      .filter(
        (batch) =>
          batch.medicineId === medicineId &&
          !batch.quarantined &&
          daysUntil(batch.expiry) >= 0
      )
      .reduce((total, batch) => total + batch.qty, 0);
  }

  unitsIn(lines: TransferLine[]): number {
    return lines.reduce((total, line) => total + line.qty, 0);
  }

  valueOf(lines: TransferLine[]): number {
    return lines.reduce((total, line) => {
      const medicine = this.medicineById(line.medicineId);
      return total + line.qty * (medicine?.costPrice ?? 0);
    }, 0);
  }

  batchAllocations(transfer: StockTransfer, line: TransferLine): BatchIdentity[] {
    if (line.batches && line.batches.length > 0) return line.batches;
    if (transfer.status === 'In transit') {
      return this.peekFrom(transfer.fromId, line.medicineId, line.qty);
    }
    return [];
  }

  linesSummary(lines: TransferLine[]): string {
    if (lines.length === 1) {
      return `${this.medicineById(lines[0].medicineId)?.brand ?? 'Item'} · ${lines[0].qty} units`;
    }
    return `${lines.length} items · ${this.unitsIn(lines)} units`;
  }

  createTransfer(draft: TransferDraft): BranchActionResult {
    if (draft.fromId === draft.toId) {
      return { ok: false, message: 'Choose two different locations for the transfer.' };
    }

    const source = this.branchById(draft.fromId);
    const destination = this.branchById(draft.toId);
    if (!source || !destination) {
      return { ok: false, message: 'Select a source and destination location.' };
    }

    const lines = draft.lines.filter((line) => line.qty > 0);
    if (lines.length === 0) {
      return { ok: false, message: 'Add at least one medicine with a quantity above zero.' };
    }

    for (const line of lines) {
      const available = this.availableAt(draft.fromId, line.medicineId);
      if (line.qty > available) {
        const medicine = this.medicineById(line.medicineId);
        return {
          ok: false,
          message: `${medicine?.brand ?? 'That item'} has only ${available} units available at ${source.name}.`
        };
      }
    }

    const transfer: StockTransfer = {
      id: this.transferId(),
      fromId: draft.fromId,
      toId: draft.toId,
      status: 'Requested',
      lines,
      requestedBy: 'Yitayew A.',
      carrier: draft.carrier,
      note: draft.note.trim(),
      createdAt: new Date().toISOString()
    };

    this.transfers.update((transfers) => [transfer, ...transfers]);
    return {
      ok: true,
      message: `${transfer.id} requested — ${source.name} to ${destination.name}.`
    };
  }

  approveTransfer(id: string): BranchActionResult {
    const transfer = this.transfers().find((item) => item.id === id);
    if (!transfer || transfer.status !== 'Requested') {
      return { ok: false, message: 'Only requested transfers can be approved.' };
    }

    this.transfers.update((transfers) =>
      transfers.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'Approved',
              approvedBy: 'Yitayew A.',
              approvedAt: new Date().toISOString()
            }
          : item
      )
    );

    return { ok: true, message: `${id} approved and queued for dispatch.` };
  }

  dispatchTransfer(id: string): BranchActionResult {
    const transfer = this.transfers().find((item) => item.id === id);
    if (!transfer || transfer.status !== 'Approved') {
      return { ok: false, message: 'Only approved transfers can be dispatched.' };
    }

    for (const line of transfer.lines) {
      const available = this.availableAt(transfer.fromId, line.medicineId);
      if (line.qty > available) {
        const medicine = this.medicineById(line.medicineId);
        return {
          ok: false,
          message: `${medicine?.brand ?? 'That item'} has only ${available} units at ${this.branchName(
            transfer.fromId
          )}. Adjust the transfer before dispatching.`
        };
      }
    }

    const lines = transfer.lines.map((line) => ({
      ...line,
      batches: this.takeFrom(transfer.fromId, line.medicineId, line.qty)
    }));

    this.transfers.update((transfers) =>
      transfers.map((item) =>
        item.id === id
          ? { ...item, lines, status: 'In transit', dispatchedAt: new Date().toISOString() }
          : item
      )
    );

    return {
      ok: true,
      message: `${id} dispatched to ${this.branchName(transfer.toId)} with ${this.unitsIn(
        transfer.lines
      )} units.`
    };
  }

  receiveTransfer(id: string): BranchActionResult {
    const transfer = this.transfers().find((item) => item.id === id);
    if (!transfer || transfer.status !== 'In transit') {
      return { ok: false, message: 'Only transfers in transit can be received.' };
    }

    const lines = transfer.lines.map((line) => {
      const allocations =
        line.batches && line.batches.length > 0
          ? line.batches
          : this.peekFrom(transfer.fromId, line.medicineId, line.qty);
      allocations.forEach((allocation) =>
        this.addTo(transfer.toId, line.medicineId, allocation)
      );
      return { ...line, batches: allocations };
    });

    this.transfers.update((transfers) =>
      transfers.map((item) =>
        item.id === id
          ? { ...item, lines, status: 'Received', receivedAt: new Date().toISOString() }
          : item
      )
    );

    return {
      ok: true,
      message: `${id} received at ${this.branchName(transfer.toId)} — stock is on the shelf.`
    };
  }

  declineTransfer(id: string, reason = 'Declined at head office.'): BranchActionResult {
    const transfer = this.transfers().find((item) => item.id === id);
    if (!transfer || (transfer.status !== 'Requested' && transfer.status !== 'Approved')) {
      return { ok: false, message: 'Only requested or approved transfers can be declined.' };
    }

    this.transfers.update((transfers) =>
      transfers.map((item) =>
        item.id === id ? { ...item, status: 'Declined', declinedReason: reason } : item
      )
    );

    return { ok: true, message: `${id} declined. The requesting branch has been notified.` };
  }

  createRequisition(draft: RequisitionDraft): BranchActionResult {
    const branch = this.branchById(draft.branchId);
    if (!branch || branch.kind !== 'branch') {
      return { ok: false, message: 'Select a branch to request stock for.' };
    }

    const lines = draft.lines.filter((line) => line.qty > 0);
    if (lines.length === 0) {
      return { ok: false, message: 'Add at least one medicine with a quantity above zero.' };
    }

    const requisition: Requisition = {
      id: this.requisitionId(),
      branchId: draft.branchId,
      status: 'Pending',
      lines,
      requestedBy: branch.manager,
      urgency: draft.urgency,
      note: draft.note.trim(),
      createdAt: new Date().toISOString()
    };

    this.requisitions.update((requisitions) => [requisition, ...requisitions]);
    return {
      ok: true,
      message: `${requisition.id} raised for ${branch.name} — waiting for head-office approval.`
    };
  }

  approveRequisition(id: string): BranchActionResult {
    const requisition = this.requisitions().find((item) => item.id === id);
    if (!requisition || requisition.status !== 'Pending') {
      return { ok: false, message: 'Only pending requisitions can be approved.' };
    }

    this.requisitions.update((requisitions) =>
      requisitions.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'Approved',
              decidedBy: 'Yitayew A.',
              decidedAt: new Date().toISOString()
            }
          : item
      )
    );

    return {
      ok: true,
      message: `${id} approved — fulfil it to create a warehouse transfer.`
    };
  }

  rejectRequisition(id: string, reason = 'Declined by head office.'): BranchActionResult {
    const requisition = this.requisitions().find((item) => item.id === id);
    if (
      !requisition ||
      (requisition.status !== 'Pending' && requisition.status !== 'Approved')
    ) {
      return { ok: false, message: 'Only pending or approved requisitions can be rejected.' };
    }

    this.requisitions.update((requisitions) =>
      requisitions.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'Rejected',
              decidedBy: 'Yitayew A.',
              decidedAt: new Date().toISOString(),
              reason
            }
          : item
      )
    );

    return { ok: true, message: `${id} rejected. ${this.branchName(requisition.branchId)} notified.` };
  }

  fulfilRequisition(id: string): BranchActionResult {
    const requisition = this.requisitions().find((item) => item.id === id);
    if (!requisition || requisition.status !== 'Approved') {
      return { ok: false, message: 'Approve the requisition before fulfilling it.' };
    }

    for (const line of requisition.lines) {
      const available = this.availableAt('br-wh', line.medicineId);
      if (line.qty > available) {
        const medicine = this.medicineById(line.medicineId);
        return {
          ok: false,
          message: `${medicine?.brand ?? 'That item'} needs ${line.qty} units but the warehouse has ${available}.`
        };
      }
    }

    const transfer: StockTransfer = {
      id: this.transferId(),
      fromId: 'br-wh',
      toId: requisition.branchId,
      status: 'Approved',
      lines: requisition.lines,
      requestedBy: requisition.requestedBy,
      approvedBy: 'Yitayew A.',
      carrier: 'Own van',
      note: `Fulfils ${requisition.id}. ${requisition.note}`.trim(),
      createdAt: new Date().toISOString(),
      approvedAt: new Date().toISOString(),
      requisitionId: requisition.id
    };

    this.transfers.update((transfers) => [transfer, ...transfers]);
    this.requisitions.update((requisitions) =>
      requisitions.map((item) =>
        item.id === id ? { ...item, status: 'Fulfilled', fulfilledTransferId: transfer.id } : item
      )
    );

    return {
      ok: true,
      message: `${requisition.id} fulfilled — ${transfer.id} is approved and ready to dispatch.`
    };
  }

  private transferId(): string {
    return `TR-2026-${String(this.nextTransferNo++).padStart(4, '0')}`;
  }

  private requisitionId(): string {
    return `RQ-2026-${String(this.nextRequisitionNo++).padStart(4, '0')}`;
  }

  private takeFrom(branchId: string, medicineId: string, qty: number): BatchIdentity[] {
    if (this.isWarehouse(branchId)) {
      const allocations: BatchIdentity[] = [];
      let remaining = qty;
      const batches = this.inventory
        .batches()
        .filter(
          (batch) =>
            batch.medicineId === medicineId &&
            !batch.quarantined &&
            daysUntil(batch.expiry) >= 0 &&
            batch.qty > 0
        )
        .sort((a, b) => a.expiry.localeCompare(b.expiry));

      for (const batch of batches) {
        if (remaining <= 0) break;
        const take = Math.min(batch.qty, remaining);
        if (this.inventory.deductBatch(batch.id, take)) {
          allocations.push({ batchNo: batch.batchNo, expiry: batch.expiry, qty: take });
          remaining -= take;
        }
      }
      return allocations;
    }

    const lines = this.branchStock()[branchId] ?? [];
    const line = lines.find((item) => item.medicineId === medicineId);
    if (!line) return [];

    const allocations: BatchIdentity[] = [];
    const nextBatches: BatchIdentity[] = [];
    let remaining = qty;

    for (const batch of [...line.batches].sort((a, b) => a.expiry.localeCompare(b.expiry))) {
      if (remaining > 0 && daysUntil(batch.expiry) >= 0) {
        const take = Math.min(batch.qty, remaining);
        if (take > 0) {
          allocations.push({ batchNo: batch.batchNo, expiry: batch.expiry, qty: take });
          remaining -= take;
        }
        if (batch.qty > take) nextBatches.push({ ...batch, qty: batch.qty - take });
      } else {
        nextBatches.push(batch);
      }
    }

    this.branchStock.update((stock) => ({
      ...stock,
      [branchId]: lines.map((item) =>
        item.medicineId === medicineId
          ? this.syncLine({ ...item, batches: nextBatches })
          : item
      )
    }));
    return allocations;
  }

  /** Rebuilds batch identity for transfers dispatched before allocations were recorded. */
  private peekFrom(branchId: string, medicineId: string, qty: number): BatchIdentity[] {
    const allocations: BatchIdentity[] = [];
    let remaining = qty;

    if (this.isWarehouse(branchId)) {
      const batches = this.inventory
        .batches()
        .filter(
          (batch) =>
            batch.medicineId === medicineId &&
            !batch.quarantined &&
            daysUntil(batch.expiry) >= 0 &&
            batch.qty > 0
        )
        .sort((a, b) => a.expiry.localeCompare(b.expiry));

      for (const batch of batches) {
        if (remaining <= 0) break;
        const take = Math.min(batch.qty, remaining);
        allocations.push({ batchNo: batch.batchNo, expiry: batch.expiry, qty: take });
        remaining -= take;
      }
      return allocations;
    }

    const line = (this.branchStock()[branchId] ?? []).find(
      (item) => item.medicineId === medicineId
    );
    const batches = [...(line?.batches ?? [])].sort((a, b) =>
      a.expiry.localeCompare(b.expiry)
    );

    for (const batch of batches) {
      if (remaining <= 0) break;
      if (daysUntil(batch.expiry) < 0) continue;
      const take = Math.min(batch.qty, remaining);
      allocations.push({ batchNo: batch.batchNo, expiry: batch.expiry, qty: take });
      remaining -= take;
    }
    return allocations;
  }

  private addTo(branchId: string, medicineId: string, allocation: BatchIdentity): void {
    if (this.isWarehouse(branchId)) {
      const existing = this.inventory
        .batches()
        .find(
          (batch) =>
            batch.medicineId === medicineId &&
            batch.batchNo === allocation.batchNo &&
            batch.expiry === allocation.expiry &&
            !batch.quarantined
        );
      if (existing) {
        this.inventory.restockBatch(existing.id, allocation.qty);
        return;
      }
      this.inventory.addBatch({
        medicineId,
        batchNo: allocation.batchNo,
        expiry: allocation.expiry,
        qty: allocation.qty,
        location: 'Warehouse returns'
      });
      return;
    }

    this.branchStock.update((stock) => {
      const lines = stock[branchId] ?? [];
      const existing = lines.find((line) => line.medicineId === medicineId);

      if (existing) {
        const sameBatch = (batch: BatchIdentity): boolean =>
          batch.batchNo === allocation.batchNo && batch.expiry === allocation.expiry;
        const batches = existing.batches.some(sameBatch)
          ? existing.batches.map((batch) =>
              sameBatch(batch) ? { ...batch, qty: batch.qty + allocation.qty } : batch
            )
          : [...existing.batches, { ...allocation }];
        return {
          ...stock,
          [branchId]: lines.map((line) =>
            line.medicineId === medicineId
              ? this.syncLine({ ...line, batches })
              : line
          )
        };
      }

      const medicine = this.medicineById(medicineId);
      return {
        ...stock,
        [branchId]: [
          ...lines,
          {
            medicineId,
            onHand: allocation.qty,
            reorderMin: Math.max(20, Math.round((medicine?.reorderMin ?? 60) / 3)),
            shelf: 'Receiving bay',
            batches: [{ ...allocation }]
          }
        ]
      };
    });
  }

  private syncLine(line: BranchStockLine): BranchStockLine {
    return {
      ...line,
      onHand: line.batches.reduce((total, batch) => total + batch.qty, 0)
    };
  }

  private seedBranchStock(): Record<string, BranchStockLine[]> {
    const templates = this.inventory
      .batches()
      .filter((batch) => !batch.quarantined && daysUntil(batch.expiry) >= 0);
    const stock: Record<string, BranchStockLine[]> = {};

    for (const [branchId, lines] of Object.entries(BRANCH_STOCK)) {
      stock[branchId] = lines.map((line) => ({
        ...line,
        batches: this.distributeBranchBatches(
          line.onHand,
          templates.filter((batch) => batch.medicineId === line.medicineId)
        )
      }));
    }
    return stock;
  }

  private distributeBranchBatches(total: number, templates: Batch[]): BatchIdentity[] {
    if (total <= 0) return [];

    const sorted = [...templates].sort((a, b) => a.expiry.localeCompare(b.expiry));
    if (sorted.length === 0) {
      return [{ batchNo: 'OPEN-BAL', expiry: isoDaysFromNow(180), qty: total }];
    }

    const weight = sorted.reduce((sum, batch) => sum + batch.qty, 0);
    const batches: BatchIdentity[] = [];
    let remaining = total;

    sorted.forEach((batch, index) => {
      const isLast = index === sorted.length - 1;
      const suggested =
        weight > 0
          ? Math.round((total * batch.qty) / weight)
          : Math.round(total / sorted.length);
      const share = isLast ? remaining : Math.min(remaining, Math.max(1, suggested));
      if (share > 0) {
        batches.push({ batchNo: batch.batchNo, expiry: batch.expiry, qty: share });
        remaining -= share;
      }
    });

    return batches;
  }
}
