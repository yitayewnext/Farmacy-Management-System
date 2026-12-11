import { Injectable, computed, inject } from '@angular/core';
import { Observable, firstValueFrom, forkJoin, of } from 'rxjs';
import { ApiClient } from './api/api-client';
import type { ApiParams } from './api/api.models';
import { workspaceData } from './api/workspace-data';
import type {
  BatchDto,
  BatchMatchDto,
  BatchValueDto,
  ControlledReportDto,
  ControlledRowDto,
  DashboardSummaryDto,
  ExpiryReportDto,
  MarginReportDto,
  MedicineMarginRowDto,
  MedicineRefDto,
  MedicineSaleDto,
  MovementRowDto,
  PatientRefDto,
  QuarantineResultDto,
  RecallResultDto,
  SalesSummaryDto
} from './api/generated.models';
import type { Batch } from './inventory';

// Every figure on the report pages is computed by the API (`/reports/*`, `/dashboard/summary`):
// the browser only asks for a window and renders what comes back.

export type ReportPeriod = 30 | 90 | 365;

export type MovementBand = 'fast' | 'steady' | 'slow' | 'dead';

export interface PeriodOption {
  days: ReportPeriod;
  label: string;
}

export const REPORT_PERIODS: PeriodOption[] = [
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: '12 months' }
];

export const MOVEMENT_BANDS: MovementBand[] = ['fast', 'steady', 'slow', 'dead'];

export const BAND_LABEL: Record<MovementBand, string> = {
  fast: 'Fast',
  steady: 'Steady',
  slow: 'Slow',
  dead: 'Dead'
};

export const BAND_HINT: Record<MovementBand, string> = {
  fast: 'Under 30 days of cover',
  steady: '30–90 days of cover',
  slow: 'Over 90 days of cover',
  dead: 'No sales in period'
};

/** Reports the API can export as CSV. */
export type ExportableReport = 'sales' | 'movement' | 'margins' | 'expiry' | 'controlled';

/** Batches within this many days of expiry count as "at risk". */
export const AT_RISK_DAYS = 30;

export type ReportMedicine = MedicineRefDto;

export interface MoneyTotals {
  revenue: number;
  cost: number;
  margin: number;
  marginPct: number;
  units: number;
}

export interface DailySales {
  date: string;
  revenue: number;
  units: number;
}

export interface SalesSummary {
  totals: MoneyTotals;
  invoices: number;
  daily: DailySales[];
}

/** One invoiced sale of a medicine. */
export interface SalesLine {
  reference: string;
  at: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface MovementRow {
  medicine: ReportMedicine;
  units: number;
  velocity: number;
  daysCover: number | null;
  capital: number;
  band: MovementBand;
}

export interface CategoryMarginRow extends MoneyTotals {
  category: string;
  medicines: number;
}

export interface SegmentMarginRow extends MoneyTotals {
  label: string;
  detail: string;
}

export interface MedicineMarginRow extends MoneyTotals {
  medicine: ReportMedicine;
}

export interface MarginReport {
  totals: MoneyTotals;
  categories: CategoryMarginRow[];
  segments: SegmentMarginRow[];
}

export interface ExpiryWriteOff {
  id: string;
  medicineId: string;
  batchNo: string;
  qty: number;
  value: number;
  loggedAt: string;
  user: string;
  note: string;
  medicine: ReportMedicine | null;
}

export interface ReportBatch {
  id: string;
  medicineId: string;
  batchNo: string;
  expiry: string;
  qty: number;
  location: string;
  quarantined: boolean;
}

export interface BatchValue {
  batch: ReportBatch;
  medicineName: string;
  value: number;
}

export interface ExpiryCategoryRow {
  category: string;
  writeOffValue: number;
  writeOffUnits: number;
  atRiskValue: number;
  atRiskUnits: number;
}

export interface ExpiryReport {
  writeOffValue: number;
  atRiskValue: number;
  expiredValue: number;
  writeOffs: ExpiryWriteOff[];
  byCategory: ExpiryCategoryRow[];
  atRiskBatches: BatchValue[];
  expiredBatches: BatchValue[];
}

export type ControlledSchedule = 'Schedule II' | 'Schedule IV';

export interface ControlledRow {
  id: string;
  medicineId: string;
  medicine: ReportMedicine | null;
  schedule: ControlledSchedule;
  direction: 'Dispensed' | 'Returned';
  qty: number;
  patient: PatientRefDto | null;
  doctorName: string;
  pharmacist: string;
  prescriptionNumber: string;
  dispenseId: string | null;
  branchName: string;
  loggedAt: string;
  balanceAfter: number;
  note: string;
}

export interface ControlledSummary {
  entries: number;
  dispensedUnits: number;
  returnedUnits: number;
  scheduleTwo: number;
}

export interface ControlledReport {
  summary: ControlledSummary;
  rows: ControlledRow[];
}

export interface BatchMatch {
  batchNo: string;
  medicine: ReportMedicine | null;
  units: number;
  locations: string[];
  soldUnits: number;
  expired: boolean;
  quarantined: boolean;
}

export interface RecallCustomer {
  patient: PatientRefDto | null;
  dispensedAt: string;
  dispenseNo: string;
  pharmacist: string;
  qty: number;
}

export interface RecallReturn {
  id: string;
  number: string;
  patientName: string;
  qty: number;
  reason: string;
  disposition: string;
  loggedAt: string;
}

export interface RecallBatch extends Batch {
  branchName: string;
}

export interface RecallResult {
  batchNo: string;
  medicine: ReportMedicine | null;
  batches: RecallBatch[];
  shelfUnits: number;
  dispensedUnits: number;
  returnedUnits: number;
  exposureUnits: number;
  customers: RecallCustomer[];
  returns: RecallReturn[];
}

/** Headline figures for the reports hub; parts the user may not see are null. */
export interface ReportsOverview {
  expiry: ExpiryReport | null;
  deadStockCount: number | null;
  deadStockCapital: number | null;
  margins: MarginReport | null;
  controlledEntries: number | null;
  soldBatches: number | null;
}

/** A report window: the last `days` days up to today, or explicit `from`–`to` dates (inclusive). */
export interface ReportRange {
  days: number;
  from?: string;
  to?: string;
}

const MS_DAY = 86_400_000;

export function isoDay(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function rangeForDays(days: number): ReportRange {
  return { days };
}

/** An inclusive date range, or null when a date is missing or the end is before the start. */
export function rangeForDates(from: string, to: string): ReportRange | null {
  if (!from || !to) return null;
  const start = Date.parse(`${from}T00:00:00`);
  const end = Date.parse(`${to}T00:00:00`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return null;
  return { from, to, days: Math.round((end - start) / MS_DAY) + 1 };
}

/** The `days` days ending `endDaysAgo` days before today, as explicit dates. */
export function rangeEndingDaysAgo(days: number, endDaysAgo = 0, today = new Date()): ReportRange {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() - endDaysAgo);
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1));
  return { days, from: isoDay(start), to: isoDay(end) };
}

export function rangeParams(range: ReportRange | null | undefined): ApiParams {
  if (!range) return {};
  return range.from && range.to ? { from: range.from, to: range.to } : { days: range.days };
}

interface ReportsSnapshot {
  overview: ReportsOverview | null;
  sales: SalesSummary | null;
  movement: MovementRow[] | null;
  margins: MarginReport | null;
  categoryMargins: MedicineMarginRow[];
  expiry: ExpiryReport | null;
  controlled: ControlledReport | null;
  soldBatches: string[];
  matches: BatchMatch[];
  recall: RecallResult | null;
  medicineSales: SalesLine[];
  medicineBatches: ReportBatch[];
}

const EMPTY: ReportsSnapshot = {
  overview: null,
  sales: null,
  movement: null,
  margins: null,
  categoryMargins: [],
  expiry: null,
  controlled: null,
  soldBatches: [],
  matches: [],
  recall: null,
  medicineSales: [],
  medicineBatches: []
};

const LOAD_ERROR = 'Could not load the report. Try again.';

@Injectable({ providedIn: 'root' })
export class ReportsStore {
  private readonly api = inject(ApiClient);
  private readonly state = workspaceData<ReportsSnapshot>(EMPTY);
  private readonly tokens = new Map<string, number>();

  readonly error = this.state.error;

  readonly canViewFinancial = computed(() => this.can('reports.financial'));
  readonly canOverseeControlled = computed(() => this.can('controlled.oversee'));
  readonly canQuarantine = computed(() => this.can('adjustments.approve'));

  readonly overview = computed(() => this.state.data().overview);
  readonly sales = computed(() => this.state.data().sales);
  readonly movement = computed(() => this.state.data().movement ?? []);
  readonly movementLoaded = computed(() => this.state.data().movement !== null);
  readonly margins = computed(() => this.state.data().margins);
  readonly categoryMargins = computed(() => this.state.data().categoryMargins);
  readonly expiry = computed(() => this.state.data().expiry);
  readonly controlled = computed(() => this.state.data().controlled);
  readonly soldBatchNumbers = computed(() => this.state.data().soldBatches);
  readonly matches = computed(() => this.state.data().matches);
  readonly recall = computed(() => this.state.data().recall);
  readonly medicineSales = computed(() => this.state.data().medicineSales);
  readonly medicineBatches = computed(() => this.state.data().medicineBatches);

  /** Headline figures for the hub: each part is fetched only if the user may see it. */
  async loadOverview(): Promise<void> {
    const financial = this.canViewFinancial();
    const days = { days: 90 };
    await this.fetch(
      'overview',
      forkJoin({
        expiry: this.api.get<ExpiryReportDto>('reports/expiry', {
          params: { ...days, atRiskDays: AT_RISK_DAYS }
        }),
        movement: this.api.get<MovementRowDto[]>('reports/movement', { params: days }),
        margins: financial
          ? this.api.get<MarginReportDto>('reports/margins', { params: days })
          : of(null),
        controlled: this.canOverseeControlled()
          ? this.api.get<ControlledReportDto>('reports/controlled')
          : of(null),
        sold: this.api.get<string[]>('reports/recall/sold-batches')
      }),
      (result) => {
        const dead = result.movement.filter((row) => row.band === 'dead');
        this.patch({
          soldBatches: result.sold,
          overview: {
            expiry: mapExpiry(result.expiry),
            deadStockCount: dead.length,
            deadStockCapital: dead.reduce((total, row) => total + row.capital, 0),
            margins: result.margins ? mapMargins(result.margins) : null,
            controlledEntries: result.controlled?.summary.entries ?? null,
            soldBatches: result.sold.length
          }
        });
      }
    );
  }

  loadSales(range: ReportRange): Promise<boolean> {
    return this.fetch(
      'sales',
      this.api.get<SalesSummaryDto>('reports/sales', { params: rangeParams(range) }),
      (dto) => this.patch({ sales: mapSales(dto) })
    );
  }

  /** A sales summary for a window, returned rather than stored. */
  async fetchSales(range: ReportRange): Promise<SalesSummary | null> {
    try {
      return mapSales(
        await firstValueFrom(
          this.api.get<SalesSummaryDto>('reports/sales', { params: rangeParams(range) })
        )
      );
    } catch {
      return null;
    }
  }

  loadMovement(range: ReportRange): Promise<boolean> {
    return this.fetch(
      'movement',
      this.api.get<MovementRowDto[]>('reports/movement', { params: rangeParams(range) }),
      (rows) => this.patch({ movement: rows.map(mapMovement) })
    );
  }

  loadMargins(range: ReportRange): Promise<boolean> {
    return this.fetch(
      'margins',
      this.api.get<MarginReportDto>('reports/margins', { params: rangeParams(range) }),
      (dto) => this.patch({ margins: mapMargins(dto) })
    );
  }

  /** Per-medicine margins within a category, or across all categories when it is omitted. */
  loadCategoryMargins(range: ReportRange, category?: string): Promise<boolean> {
    this.patch({ categoryMargins: [] });
    return this.fetch(
      'category-margins',
      this.api.get<MedicineMarginRowDto[]>('reports/margins/medicines', {
        params: { ...rangeParams(range), category: category ?? null }
      }),
      (rows) => this.patch({ categoryMargins: rows.map(mapMedicineMargin) })
    );
  }

  /** Per-medicine margins for a window, returned rather than stored. */
  async medicineMargins(range: ReportRange): Promise<MedicineMarginRow[]> {
    try {
      const rows = await firstValueFrom(
        this.api.get<MedicineMarginRowDto[]>('reports/margins/medicines', {
          params: rangeParams(range)
        })
      );
      return rows.map(mapMedicineMargin);
    } catch {
      return [];
    }
  }

  loadExpiry(range: ReportRange | null): Promise<boolean> {
    return this.fetch(
      'expiry',
      this.api.get<ExpiryReportDto>('reports/expiry', {
        params: { ...rangeParams(range), atRiskDays: AT_RISK_DAYS }
      }),
      (dto) => this.patch({ expiry: mapExpiry(dto) })
    );
  }

  loadControlled(range: ReportRange | null): Promise<boolean> {
    return this.fetch(
      'controlled',
      this.api.get<ControlledReportDto>('reports/controlled', { params: rangeParams(range) }),
      (dto) =>
        this.patch({
          controlled: { summary: dto.summary, rows: dto.rows.map(mapControlled) }
        })
    );
  }

  loadSoldBatches(): Promise<boolean> {
    return this.fetch(
      'sold-batches',
      this.api.get<string[]>('reports/recall/sold-batches'),
      (numbers) => this.patch({ soldBatches: numbers })
    );
  }

  searchBatches(query: string): Promise<boolean> {
    const needle = query.trim();
    if (!needle) {
      this.tokens.set('matches', (this.tokens.get('matches') ?? 0) + 1);
      this.patch({ matches: [] });
      return Promise.resolve(true);
    }
    return this.fetch(
      'matches',
      this.api.get<BatchMatchDto[]>('reports/recall/batches', { params: { query: needle } }),
      (rows) => this.patch({ matches: rows })
    );
  }

  loadRecall(batchNo: string | null): Promise<boolean> {
    if (!batchNo) {
      this.tokens.set('recall', (this.tokens.get('recall') ?? 0) + 1);
      this.patch({ recall: null });
      return Promise.resolve(true);
    }
    return this.fetch(
      'recall',
      this.api.get<RecallResultDto>(`reports/recall/${encodeURIComponent(batchNo)}`),
      (dto) => this.patch({ recall: mapRecall(dto) })
    );
  }

  loadMedicineSales(medicineId: string | null, range: ReportRange, take = 8): Promise<boolean> {
    this.patch({ medicineSales: [] });
    if (!medicineId) {
      this.tokens.set('medicine-sales', (this.tokens.get('medicine-sales') ?? 0) + 1);
      return Promise.resolve(true);
    }
    return this.fetch(
      'medicine-sales',
      this.api.get<MedicineSaleDto[]>(`reports/medicines/${medicineId}/sales`, {
        params: { ...rangeParams(range), take }
      }),
      (rows) =>
        this.patch({
          medicineSales: rows.map((row) => ({
            reference: row.invoiceNumber,
            at: row.date,
            qty: row.quantity,
            unitPrice: row.unitPrice,
            lineTotal: row.lineTotal
          }))
        })
    );
  }

  /** Stocked batches of one medicine, for the movement drill-down. */
  loadMedicineBatches(medicineId: string | null): Promise<boolean> {
    this.patch({ medicineBatches: [] });
    if (!medicineId) {
      this.tokens.set('medicine-batches', (this.tokens.get('medicine-batches') ?? 0) + 1);
      return Promise.resolve(true);
    }
    return this.fetch(
      'medicine-batches',
      this.api.allPages<BatchDto>('inventory/batches', { params: { medicineId } }),
      (rows) =>
        this.patch({
          medicineBatches: rows
            .filter((row) => row.quantityOnHand > 0)
            .map((row) => ({
              id: row.id,
              medicineId: row.medicineId,
              batchNo: row.batchNo,
              expiry: row.expiry,
              qty: row.quantityOnHand,
              location: row.location ? `${row.branchName} · ${row.location}` : row.branchName,
              quarantined: row.quarantined
            }))
            .sort((a, b) => a.expiry.localeCompare(b.expiry))
        })
    );
  }

  async quarantineBatch(batchNo: string): Promise<number> {
    const result = await firstValueFrom(
      this.api.post<QuarantineResultDto>(
        `reports/recall/${encodeURIComponent(batchNo)}/quarantine`
      )
    );
    if (this.recall()?.batchNo === batchNo) await this.loadRecall(batchNo);
    return result.batches;
  }

  /** Downloads the API's CSV rendering of a report for the given window. */
  async export(report: ExportableReport, range: ReportRange | null): Promise<boolean> {
    try {
      await firstValueFrom(
        this.api.download(`reports/export/${report}`, `${report}-report.csv`, {
          params: rangeParams(range)
        })
      );
      return true;
    } catch (error) {
      this.state.fail(error, 'Could not export the report.');
      return false;
    }
  }

  dashboard(): Promise<DashboardSummaryDto | null> {
    return firstValueFrom(this.api.get<DashboardSummaryDto>('dashboard/summary')).catch(
      () => null
    );
  }

  private can(permission: string): boolean {
    return this.state.user()?.permissions.includes(permission) ?? false;
  }

  private patch(changes: Partial<ReportsSnapshot>): void {
    this.state.update((value) => ({ ...value, ...changes }));
  }

  /** Runs a query whose answer is applied only if no newer request for the same report started. */
  private fetch<T>(key: string, request: Observable<T>, apply: (value: T) => void): Promise<boolean> {
    const token = (this.tokens.get(key) ?? 0) + 1;
    this.tokens.set(key, token);
    return this.state.query(request, LOAD_ERROR, (value) => {
      if (this.tokens.get(key) === token) apply(value);
    });
  }
}

function mapTotals(dto: MoneyTotals): MoneyTotals {
  return {
    revenue: dto.revenue,
    cost: dto.cost,
    margin: dto.margin,
    marginPct: dto.marginPct,
    units: dto.units
  };
}

function mapSales(dto: SalesSummaryDto): SalesSummary {
  return { totals: mapTotals(dto.totals), invoices: dto.invoices, daily: dto.daily };
}

function band(value: string): MovementBand {
  return value === 'fast' || value === 'steady' || value === 'slow' ? value : 'dead';
}

function mapMovement(dto: MovementRowDto): MovementRow {
  return {
    medicine: dto.medicine,
    units: dto.units,
    velocity: dto.velocity,
    daysCover: dto.daysCover,
    capital: dto.capital,
    band: band(dto.band)
  };
}

function mapMargins(dto: MarginReportDto): MarginReport {
  return {
    totals: mapTotals(dto.totals),
    categories: dto.categories.map((row) => ({
      ...mapTotals(row),
      category: row.category,
      medicines: row.medicines
    })),
    segments: dto.segments.map((row) => ({
      ...mapTotals(row),
      label: row.label,
      detail: row.detail
    }))
  };
}

function mapMedicineMargin(dto: MedicineMarginRowDto): MedicineMarginRow {
  return { ...mapTotals(dto), medicine: dto.medicine };
}

function mapBatchValue(dto: BatchValueDto): BatchValue {
  return {
    batch: {
      id: dto.batchId,
      medicineId: dto.medicineId,
      batchNo: dto.batchNo,
      expiry: dto.expiry,
      qty: dto.qty,
      location: dto.branchName,
      quarantined: dto.quarantined
    },
    medicineName: dto.medicineName,
    value: dto.value
  };
}

function mapExpiry(dto: ExpiryReportDto): ExpiryReport {
  return {
    writeOffValue: dto.writeOffValue,
    atRiskValue: dto.atRiskValue,
    expiredValue: dto.expiredValue,
    writeOffs: dto.writeOffs.map((row) => ({ ...row })),
    byCategory: dto.byCategory,
    atRiskBatches: dto.atRiskBatches.map(mapBatchValue),
    expiredBatches: dto.expiredBatches.map(mapBatchValue)
  };
}

function mapControlled(dto: ControlledRowDto): ControlledRow {
  return {
    id: dto.id,
    medicineId: dto.medicineId,
    medicine: dto.medicine,
    schedule: dto.schedule === 'Schedule II' ? 'Schedule II' : 'Schedule IV',
    direction: dto.direction === 'Returned' ? 'Returned' : 'Dispensed',
    qty: dto.quantity,
    patient: dto.patient,
    doctorName: dto.doctorName || '—',
    pharmacist: dto.pharmacist,
    prescriptionNumber: dto.prescriptionNumber,
    dispenseId: dto.dispenseId,
    branchName: dto.branchName,
    loggedAt: dto.loggedAt,
    balanceAfter: dto.balanceAfter,
    note: dto.note
  };
}

function mapRecall(dto: RecallResultDto): RecallResult {
  return {
    batchNo: dto.batchNo,
    medicine: dto.medicine,
    batches: dto.batches.map((batch) => ({
      id: batch.id,
      medicineId: batch.medicineId,
      branchId: batch.branchId,
      branchName: batch.branchName,
      batchNo: batch.batchNo,
      expiry: batch.expiry,
      qty: batch.quantityOnHand,
      location: batch.location,
      received: '',
      quarantined: batch.quarantined
    })),
    shelfUnits: dto.shelfUnits,
    dispensedUnits: dto.dispensedUnits,
    returnedUnits: dto.returnedUnits,
    exposureUnits: dto.exposureUnits,
    customers: dto.customers,
    returns: dto.returns.map((item) => ({
      id: item.id,
      number: item.number,
      patientName: item.patient?.name ?? 'Walk-in customer',
      qty: item.qty,
      reason: item.reason,
      disposition: item.disposition,
      loggedAt: item.loggedAt
    }))
  };
}
