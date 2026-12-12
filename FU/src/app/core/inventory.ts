import { Injectable, computed, inject } from '@angular/core';
import { Observable, forkJoin, map, tap } from 'rxjs';
import { ApiClient } from './api/api-client';
import type {
  BatchDto, CreateAdjustmentRequest, CreateBatchRequest, CreateMedicineRequest, InventoryKpiDto,
  MedicineDetailDto, MedicineDto, MedicineRequest, ReorderSuggestionDto, StockAdjustmentDto, UpdateBatchRequest
} from './api/generated.models';
import { upsert, workspaceData } from './api/workspace-data';

export type DosageForm =
  | 'Tablet'
  | 'Capsule'
  | 'Syrup'
  | 'Injection'
  | 'Ointment'
  | 'Drops'
  | 'Inhaler'
  | 'Sachet';

export type DrugSchedule = 'Rx' | 'OTC';

export type StockState = 'in-stock' | 'low' | 'out';

export type ExpiryState = 'healthy' | 'near' | 'critical' | 'expired' | 'quarantined';

export type AdjustmentReason = 'Breakage' | 'Damaged' | 'Spilled' | 'Expired' | 'Count correction';

export interface Medicine {
  available?: number;
  id: string;
  generic: string;
  brand: string;
  form: DosageForm;
  strength: string;
  category: string;
  schedule: DrugSchedule;
  sku: string;
  barcode: string;
  onHand: number;
  reorderMin: number;
  reorderMax: number;
  unitPrice: number;
  unitsPerPack?: number;
  packsPerBox?: number;
  costPrice: number;
  supplier: string;
  supplierId?: string | null;
  controlledSchedule?: string;
  leadTimeDays: number;
  shelf: string;
  storage: string;
}

export interface Batch {
  branchId?: string;
  supplierId?: string | null;
  unitCost?: number;
  state?: ExpiryState;
  id: string;
  medicineId: string;
  batchNo: string;
  expiry: string;
  qty: number;
  location: string;
  received: string;
  quarantined: boolean;
}

export interface StockAdjustment {
  quantityDelta?: number;
  id: string;
  medicineId: string;
  batchNo: string;
  reason: AdjustmentReason;
  qty: number;
  note: string;
  loggedAt: string;
  user: string;
}

export interface MedicineDraft {
  openingBatchNo?: string;
  openingExpiry?: string;
  generic: string;
  brand: string;
  form: DosageForm;
  strength: string;
  category: string;
  schedule: DrugSchedule;
  barcode: string;
  sku: string;
  onHand: number;
  reorderMin: number;
  reorderMax: number;
  unitPrice: number;
  unitsPerPack?: number;
  packsPerBox?: number;
  costPrice?: number;
  supplier: string;
  supplierId?: string | null;
  controlledSchedule?: string;
  leadTimeDays: number;
  shelf: string;
  storage: string;
}

export interface AdjustmentDraft {
  medicineId: string;
  batchId: string;
  reason: AdjustmentReason;
  qty: number;
  note: string;
}

export type QuantityUnit = 'unit' | 'pack' | 'box';

export function baseUnits(quantity: number, medicine?: Medicine, unit: QuantityUnit = 'unit'): number {
  const unitsPerPack = medicine?.unitsPerPack ?? 1;
  const factor = unit === 'box' ? unitsPerPack * (medicine?.packsPerBox ?? 1) : unit === 'pack' ? unitsPerPack : 1;
  return quantity * factor;
}

export interface BatchDraft {
  quantityUnit?: QuantityUnit;
  unitCost?: number;
  medicineId: string;
  batchNo: string;
  expiry: string;
  qty: number;
  location: string;
}

export interface BatchCorrection {
  expiry: string;
  unitCost: number;
  location: string;
  reason: string;
}

/**
 * Builds an in-store EAN-13 barcode (GS1 prefix 200–299 is reserved for internal use)
 * from a running sequence, so the same medicine count always yields the same code.
 */
export function internalBarcode(sequence: number): string {
  const body = `200${`${Math.max(0, Math.floor(sequence))}`.padStart(9, '0').slice(-9)}`;
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

export interface ReorderSuggestion {
  medicine: Medicine;
  suggestedQty: number;
  estimatedCost: number;
  state: StockState;
}

export const DOSAGE_FORMS: DosageForm[] = [
  'Tablet',
  'Capsule',
  'Syrup',
  'Injection',
  'Ointment',
  'Drops',
  'Inhaler',
  'Sachet'
];

export const THERAPEUTIC_CLASSES = [
  'Antibiotic',
  'Analgesic',
  'Antidiabetic',
  'Antihypertensive',
  'Antimalarial',
  'Antihistamine',
  'Gastrointestinal',
  'Respiratory',
  'Vitamin',
  'Electrolyte'
];

export const ADJUSTMENT_REASONS: AdjustmentReason[] = [
  'Breakage',
  'Damaged',
  'Spilled',
  'Expired',
  'Count correction'
];

const MS_DAY = 86_400_000;

function startOfToday(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

export function isoDaysFromNow(days: number): string {
  const date = new Date(startOfToday() + days * MS_DAY);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function daysUntil(iso: string): number {
  const parts = iso.split('-').map(Number);
  const target = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  return Math.round((target - startOfToday()) / MS_DAY);
}

export function expiryState(batch: Batch): ExpiryState {
  if (batch.state) return batch.state;
  const days = daysUntil(batch.expiry);
  if (days < 0) return 'expired';
  if (batch.quarantined) return 'quarantined';
  if (days <= 30) return 'critical';
  if (days <= 90) return 'near';
  return 'healthy';
}

export function stockState(medicine: Medicine): StockState {
  const available = medicine.available ?? medicine.onHand;
  if (available <= 0) return 'out';
  if (available <= medicine.reorderMin) return 'low';
  return 'in-stock';
}

export function formatMoney(value: number): string {
  return `Br ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value)}`;
}

export function formatPrice(value: number, currency = 'Br'): string {
  return `${currency} ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day) {
    return '—';
  }
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date);
}

export function formatStamp(iso: string): string {
  return formatDate(iso.slice(0, 10));
}

export function expiryHint(iso: string): string {
  const days = daysUntil(iso);
  if (days < 0) return `${Math.abs(days)} days overdue`;
  if (days === 0) return 'Expires today';
  return `in ${days} days`;
}

export function loggedAt(daysAgo: number): string {
  const date = new Date(startOfToday() - daysAgo * MS_DAY + 10 * 60 * 60 * 1000);
  return date.toISOString();
}

interface InventorySnapshot {
  medicines: Medicine[];
  batches: Batch[];
  adjustments: StockAdjustment[];
  kpis: InventoryKpiDto | null;
  reorder: ReorderSuggestionDto[];
  archived: Medicine[];
}

@Injectable({ providedIn: 'root' })
export class InventoryStore {
  private readonly api = inject(ApiClient);
  private readonly state = workspaceData<InventorySnapshot>({
    medicines: [], batches: [], adjustments: [], kpis: null, reorder: [], archived: []
  });

  readonly loading = this.state.loading;
  readonly busy = this.state.busy;
  readonly error = this.state.error;
  readonly medicines = computed(() => this.state.data().medicines);
  readonly batches = computed(() => this.state.data().batches);
  readonly adjustments = computed(() => this.state.data().adjustments);
  readonly archivedMedicines = computed(() => this.state.data().archived);
  readonly canEditCatalog = computed(() => this.state.user()?.permissions.includes('drugs.add') ?? false);
  readonly canCorrectBatches = computed(() => this.state.user()?.permissions.includes('adjustments.approve') ?? false);
  readonly totalUnits = computed(() => this.state.data().kpis?.totalUnits ?? 0);
  readonly stockValue = computed(() => this.state.data().kpis?.stockValue ?? 0);
  readonly outOfStockCount = computed(() => this.state.data().kpis?.outOfStockCount ?? 0);
  readonly expiringBatches = computed(() => this.batches().filter((batch) => !batch.quarantined && batch.qty > 0 && ['near', 'critical'].includes(expiryState(batch))));
  readonly criticalBatches = computed(() => this.expiringBatches().filter((batch) => expiryState(batch) === 'critical'));
  readonly expiredBatches = computed(() => this.batches().filter((batch) => batch.qty > 0 && expiryState(batch) === 'expired'));
  readonly quarantinedBatches = computed(() => this.batches().filter((batch) => batch.quarantined && batch.qty > 0));
  readonly categoryCount = computed(() => new Set(this.medicines().map((medicine) => medicine.category).filter(Boolean)).size);

  readonly reorderRows = computed<ReorderSuggestion[]>(() => {
    const medicines = new Map(this.medicines().map((medicine) => [medicine.id, medicine]));
    return this.state.data().reorder.flatMap((row) => {
      const medicine = medicines.get(row.medicineId);
      return medicine ? [{ medicine, suggestedQty: row.suggestedQty, estimatedCost: row.estimatedCost, state: stockState(medicine) }] : [];
    });
  });

  load(): Promise<void> {
    const options = { params: { branchId: this.state.user()?.branchId } };
    return this.state.load(() => forkJoin({
      medicines: this.api.allPages<MedicineDto>('inventory/medicines', options),
      batches: this.api.allPages<BatchDto>('inventory/batches', options),
      adjustments: this.api.allPages<StockAdjustmentDto>('inventory/adjustments', options),
      kpis: this.api.get<InventoryKpiDto>('inventory/kpis', options),
      reorder: this.api.get<ReorderSuggestionDto[]>('inventory/reorder', options)
    }).pipe(map(({ medicines, batches, adjustments, kpis, reorder }) => ({
      medicines: medicines.map(mapMedicine),
      batches: batches.map(mapBatch),
      adjustments: adjustments.map(mapAdjustment),
      kpis,
      reorder,
      archived: this.state.data().archived
    }))), 'Could not load inventory.');
  }

  medicineById(id: string): Medicine | undefined {
    return this.medicines().find((medicine) => medicine.id === id);
  }

  /** Looks up a scanned barcode, a 2D pack code or a typed SKU on the server. */
  findByCode(code: string): Observable<Medicine> {
    return this.api.get<MedicineDetailDto>('inventory/medicines/by-barcode', {
      params: { code, branchId: this.state.user()?.branchId }
    }).pipe(
      map((found) => mapMedicine(found.medicine)),
      tap((medicine) => this.state.update((state) => ({ ...state, medicines: upsert(state.medicines, medicine) })))
    );
  }

  batchesFor(medicineId: string): Batch[] {
    return this.batches()
      .filter((batch) => batch.medicineId === medicineId)
      .sort((a, b) => a.expiry.localeCompare(b.expiry));
  }

  nextExpiryFor(medicineId: string): Batch | undefined {
    return this.batchesFor(medicineId)
      .find((batch) => !batch.quarantined && batch.qty > 0 && daysUntil(batch.expiry) >= 0);
  }

  async addMedicine(draft: MedicineDraft): Promise<Medicine | undefined> {
    const request: CreateMedicineRequest = {
      ...medicineRequest(draft),
      openingStock: draft.onHand > 0 ? {
        branchId: this.state.user()?.branchId ?? null,
        batchNo: draft.openingBatchNo ?? '',
        expiry: draft.openingExpiry ?? '',
        quantity: draft.onHand,
        unitCost: draft.costPrice ?? 0,
        location: draft.shelf
      } : null
    };
    const result = await this.state.save(
      this.api.post<MedicineDto>('inventory/medicines', request), 'Could not add the medicine.',
      (item) => {
        this.state.update((state) => ({ ...state, medicines: upsert(state.medicines, mapMedicine(item)) }));
        return this.load();
      }
    );
    return result && mapMedicine(result);
  }

  async updateMedicinePrice(id: string, unitPrice: number): Promise<Medicine | undefined> {
    const medicine = this.medicineById(id);
    if (!medicine || !Number.isFinite(unitPrice) || unitPrice < 0) return undefined;
    const result = await this.state.save(
      this.api.put<MedicineDto>(`inventory/medicines/${id}`, medicineRequest({ ...medicine, unitPrice })),
      'Could not update the medicine price.', () => this.load()
    );
    return result && mapMedicine(result);
  }

  async updateMedicine(id: string, draft: MedicineDraft): Promise<Medicine | undefined> {
    const result = await this.state.save(
      this.api.put<MedicineDto>(`inventory/medicines/${id}`, medicineRequest(draft)),
      'Could not update the medicine.', () => this.load()
    );
    return result && mapMedicine(result);
  }

  async archiveMedicine(id: string): Promise<boolean> {
    const result = await this.state.save(
      this.api.delete<unknown>(`inventory/medicines/${id}`, { params: { branchId: this.state.user()?.branchId } }),
      'Could not archive the medicine.', async () => {
        await this.load();
        await this.loadArchivedMedicines();
      }
    );
    return result !== undefined;
  }

  async restoreMedicine(id: string): Promise<Medicine | undefined> {
    const result = await this.state.save(
      this.api.post<MedicineDto>(`inventory/medicines/${id}/restore`),
      'Could not restore the medicine.', async () => {
        await this.load();
        await this.loadArchivedMedicines();
      }
    );
    return result && mapMedicine(result);
  }

  loadArchivedMedicines(): Promise<boolean> {
    return this.state.query(
      this.api.allPages<MedicineDto>('inventory/medicines', { params: { includeArchived: true } }),
      'Could not load archived medicines.',
      (items) => this.state.update((state) => ({
        ...state, archived: items.filter((item) => item.isArchived).map(mapMedicine)
      }))
    );
  }

  async updateBatch(id: string, correction: BatchCorrection): Promise<Batch | undefined> {
    const request: UpdateBatchRequest = {
      expiry: correction.expiry, unitCost: correction.unitCost,
      location: correction.location.trim(), reason: correction.reason.trim()
    };
    const result = await this.state.save(this.api.put<BatchDto>(`inventory/batches/${id}`, request),
      'Could not correct the batch.', () => this.load());
    return result && mapBatch(result);
  }

  async addBatch(draft: BatchDraft): Promise<Batch | undefined> {
    const request: CreateBatchRequest = {
      medicineId: draft.medicineId, branchId: this.state.user()?.branchId ?? null,
      batchNo: draft.batchNo.trim(), expiry: draft.expiry, quantity: draft.qty, quantityUnit: draft.quantityUnit ?? null,
      unitCost: draft.unitCost ?? 0, location: draft.location.trim(), supplierId: null, note: null
    };
    const result = await this.state.save(this.api.post<BatchDto>('inventory/batches', request),
      'Could not receive the batch.', () => this.load());
    return result && mapBatch(result);
  }

  async logAdjustment(draft: AdjustmentDraft): Promise<StockAdjustment | undefined> {
    const batch = this.batches().find((item) => item.id === draft.batchId);
    const request: CreateAdjustmentRequest = {
      medicineId: draft.medicineId, batchId: draft.batchId || null,
      branchId: batch?.branchId ?? this.state.user()?.branchId ?? null,
      reason: draft.reason, quantityDelta: -draft.qty, note: draft.note.trim()
    };
    const result = await this.state.save(this.api.post<StockAdjustmentDto>('inventory/adjustments', request),
      'Could not adjust the batch.', () => this.load());
    return result && mapAdjustment(result);
  }

  async setQuarantined(id: string, quarantined: boolean): Promise<Batch | undefined> {
    const result = await this.state.save(
      this.api.put<BatchDto>(`inventory/batches/${id}/quarantine`, { quarantined }),
      'Could not update batch quarantine.', () => this.load()
    );
    return result && mapBatch(result);
  }

}

function medicineRequest(draft: MedicineDraft): MedicineRequest {
  return {
    generic: draft.generic.trim(), brand: draft.brand.trim(), form: draft.form,
    strength: draft.strength.trim(), category: draft.category, schedule: draft.schedule,
    controlledSchedule: draft.controlledSchedule ?? '', sku: draft.sku.trim(),
    barcode: draft.barcode.trim(), reorderMin: draft.reorderMin, reorderMax: draft.reorderMax,
    unitsPerPack: draft.unitsPerPack ?? 1, packsPerBox: draft.packsPerBox ?? 1,
    unitPrice: draft.unitPrice, costPrice: draft.costPrice ?? 0,
    preferredSupplierId: draft.supplierId || null, leadTimeDays: draft.leadTimeDays,
    shelf: draft.shelf.trim(), storage: draft.storage.trim()
  };
}

function mapMedicine(dto: MedicineDto): Medicine {
  return {
    ...dto, form: dto.form as DosageForm,
    // The API stores "RX". Anything that is not clearly OTC counts as prescription only.
    schedule: dto.schedule?.toUpperCase() === 'OTC' ? 'OTC' : 'Rx',
    supplier: dto.preferredSupplierName ?? '', supplierId: dto.preferredSupplierId
  };
}

function mapBatch(dto: BatchDto): Batch {
  return { ...dto, qty: dto.quantityOnHand, received: dto.receivedAt, state: dto.expiryState as ExpiryState };
}

function mapAdjustment(dto: StockAdjustmentDto): StockAdjustment {
  return { ...dto, reason: dto.reason as AdjustmentReason, qty: Math.abs(dto.quantityDelta), user: dto.loggedByName };
}
