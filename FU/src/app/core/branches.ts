import { Injectable, computed, inject } from '@angular/core';
import { forkJoin, map } from 'rxjs';
import { ApiClient } from './api/api-client';
import type { BatchDto, CreateRequisitionRequest, CreateTransferRequest, RequisitionDto, TransferDto } from './api/generated.models';
import { upsert, workspaceData } from './api/workspace-data';
import { BranchDirectoryStore, type BranchLocation } from './branch-directory';
import { InventoryStore, type Medicine, daysUntil } from './inventory';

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

export interface TransferLine {
  medicineId: string;
  qty: number;
  /** Batch allocations captured at dispatch so expiry survives the handover. */
  batches?: BatchIdentity[];
}

export interface StockTransfer {
  number: string;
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
  number: string;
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

interface BranchOperationsSnapshot {
  transfers: StockTransfer[];
  requisitions: Requisition[];
  batches: BatchDto[];
}

@Injectable({ providedIn: 'root' })
export class BranchesStore {
  private readonly api = inject(ApiClient);
  private readonly inventory = inject(InventoryStore);
  private readonly directory = inject(BranchDirectoryStore);
  private readonly state = workspaceData<BranchOperationsSnapshot>({ transfers: [], requisitions: [], batches: [] });
  readonly loading = this.state.loading;
  readonly busy = this.state.busy;
  readonly error = this.state.error;
  readonly branches = this.directory.locations;
  readonly transfers = computed(() => this.state.data().transfers);
  readonly requisitions = computed(() => this.state.data().requisitions);

  async load(): Promise<void> {
    await Promise.all([
      this.directory.load(),
      this.inventory.load(),
      this.state.load(() => forkJoin({
        transfers: this.api.allPages<TransferDto>('branch-operations/transfers'),
        requisitions: this.api.allPages<RequisitionDto>('branch-operations/requisitions'),
        batches: this.api.allPages<BatchDto>('inventory/batches')
      }).pipe(map(({ transfers, requisitions, batches }) => ({
        transfers: transfers.map(mapTransfer), requisitions: requisitions.map(mapRequisition), batches
      }))), 'Could not load branch operations.')
    ]);
  }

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

  readonly networkValue = this.directory.networkValue;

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
      )
  );

  branchById(id: string): BranchLocation | undefined {
    return this.branches().find((branch) => branch.id === id);
  }

  branchName(id: string): string {
    return this.branchById(id)?.name ?? 'Unknown location';
  }

  medicines(): Medicine[] { return this.inventory.medicines(); }
  medicineById(id: string): Medicine | undefined { return this.inventory.medicineById(id); }
  isWarehouse(id: string): boolean { return this.branchById(id)?.kind === 'warehouse'; }

  stockLinesFor(branchId: string): BranchStockLine[] {
    const groups = new Map<string, BranchStockLine>();
    for (const batch of this.state.data().batches) {
      if (batch.branchId !== branchId || batch.quantityOnHand <= 0) continue;
      const medicine = this.medicineById(batch.medicineId);
      const group = groups.get(batch.medicineId) ?? {
        medicineId: batch.medicineId, onHand: 0, reorderMin: medicine?.reorderMin ?? 0,
        shelf: batch.location, batches: []
      };
      group.onHand += batch.quantityOnHand;
      if (!batch.quarantined) group.batches.push({ batchNo: batch.batchNo, expiry: batch.expiry, qty: batch.quantityOnHand });
      groups.set(batch.medicineId, group);
    }
    return [...groups.values()];
  }

  stockValueOf(id: string): number { return this.branchById(id)?.stockValue ?? 0; }
  skuCountOf(id: string): number { return this.stockLinesFor(id).length; }
  unitCountOf(id: string): number { return this.branchById(id)?.stockUnits ?? 0; }
  lowStockLines(id: string): BranchStockLine[] {
    return this.stockLinesFor(id).filter((line) => line.onHand <= line.reorderMin);
  }

  stockAt(branchId: string, medicineId: string): number {
    return this.stockLinesFor(branchId).find((item) => item.medicineId === medicineId)?.onHand ?? 0;
  }

  availableAt(branchId: string, medicineId: string): number {
    return this.state.data().batches.filter((batch) => batch.branchId === branchId && batch.medicineId === medicineId
      && !batch.quarantined && daysUntil(batch.expiry) >= 0).reduce((sum, batch) => sum + batch.quantityOnHand, 0);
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

  batchAllocations(_transfer: StockTransfer, line: TransferLine): BatchIdentity[] {
    return line.batches ?? [];
  }

  linesSummary(lines: TransferLine[]): string {
    if (lines.length === 1) {
      return `${this.medicineById(lines[0].medicineId)?.brand ?? 'Item'} · ${lines[0].qty} units`;
    }
    return `${lines.length} items · ${this.unitsIn(lines)} units`;
  }

  createTransfer(draft: TransferDraft, requisitionId: string | null = null): Promise<BranchActionResult> {
    const request: CreateTransferRequest = {
      fromBranchId: draft.fromId || null, toBranchId: draft.toId, carrier: draft.carrier,
      note: draft.note, requisitionId, lines: draft.lines.map(({ medicineId, qty }) => ({ medicineId, quantity: qty }))
    };
    return this.saveTransfer('transfers', 'Transfer requested.', request);
  }

  approveTransfer(id: string) { return this.saveTransfer(`transfers/${id}/approve`, 'Transfer approved.'); }
  dispatchTransfer(id: string) { return this.saveTransfer(`transfers/${id}/dispatch`, 'Transfer dispatched.'); }
  receiveTransfer(id: string) { return this.saveTransfer(`transfers/${id}/receive`, 'Transfer received.'); }
  declineTransfer(id: string, reason = 'Declined at head office.') {
    return this.saveTransfer(`transfers/${id}/decline`, 'Transfer declined.', { reason });
  }

  createRequisition(draft: RequisitionDraft): Promise<BranchActionResult> {
    const request: CreateRequisitionRequest = {
      branchId: draft.branchId || null, urgency: draft.urgency, note: draft.note,
      lines: draft.lines.map(({ medicineId, qty }) => ({ medicineId, quantity: qty }))
    };
    return this.saveRequisition('requisitions', 'Requisition requested.', request);
  }

  approveRequisition(id: string) { return this.saveRequisition(`requisitions/${id}/approve`, 'Requisition approved.', {}); }
  rejectRequisition(id: string, reason = 'Declined by head office.') {
    return this.saveRequisition(`requisitions/${id}/reject`, 'Requisition rejected.', { reason });
  }

  async fulfilRequisition(id: string): Promise<BranchActionResult> {
    const requisition = this.requisitions().find((item) => item.id === id);
    const source = this.warehouse();
    if (!requisition || !source) return { ok: false, message: 'Set up a warehouse before creating the requisition transfer.' };
    return this.createTransfer({
      fromId: source.id, toId: requisition.branchId, carrier: TRANSFER_CARRIERS[0],
      note: 'Fulfil ' + requisition.number, lines: requisition.lines
    }, id);
  }

  private async saveTransfer(route: string, message: string, request: unknown = null): Promise<BranchActionResult> {
    const result = await this.state.save(this.api.post<TransferDto>('branch-operations/' + route, request),
      'Could not save the transfer.', async (item) => {
        this.state.update((state) => ({ ...state, transfers: upsert(state.transfers, mapTransfer(item)) }));
        await this.load();
      });
    return result ? { ok: true, message: result.number + ' · ' + message } : { ok: false, message: this.error() || 'Could not save the transfer.' };
  }

  private async saveRequisition(route: string, message: string, request: unknown): Promise<BranchActionResult> {
    const result = await this.state.save(this.api.post<RequisitionDto>('branch-operations/' + route, request),
      'Could not save the requisition.', (item) => this.state.update((state) => ({
        ...state, requisitions: upsert(state.requisitions, mapRequisition(item))
      })));
    return result ? { ok: true, message: result.number + ' · ' + message } : { ok: false, message: this.error() || 'Could not save the requisition.' };
  }
}

function mapTransfer(dto: TransferDto): StockTransfer {
  return {
    ...dto, fromId: dto.fromBranchId, toId: dto.toBranchId, status: dto.status as TransferStatus,
    requestedBy: dto.requestedByName, approvedBy: dto.approvedByName ?? undefined,
    approvedAt: dto.approvedAt ?? undefined, dispatchedAt: dto.dispatchedAt ?? undefined,
    receivedAt: dto.receivedAt ?? undefined, requisitionId: dto.requisitionId ?? undefined,
    lines: dto.lines.map((line) => ({
      ...line, qty: line.quantity, batches: line.allocations.map((item) => ({ ...item, qty: item.quantity }))
    }))
  };
}

function mapRequisition(dto: RequisitionDto): Requisition {
  return {
    ...dto, status: dto.status as RequisitionStatus, urgency: dto.urgency as RequisitionUrgency,
    requestedBy: dto.requestedByName, decidedBy: dto.decidedByName ?? undefined,
    decidedAt: dto.decidedAt ?? undefined, fulfilledTransferId: dto.fulfilledTransferId ?? undefined,
    lines: dto.lines.map((line) => ({ ...line, qty: line.quantity }))
  };
}
