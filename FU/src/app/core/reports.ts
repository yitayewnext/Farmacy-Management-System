import { Injectable, computed, inject } from '@angular/core';
import { ApiClient } from './api/api-client';
import { firstValueFrom } from 'rxjs';
import type { QuarantineResultDto } from './api/generated.models';
import { Batch, InventoryStore, Medicine, daysUntil } from './inventory';
import {
  ControlledEntry,
  DispenseReturn,
  DispensingStore,
  Patient
} from './dispensing';
import { BillingStore } from './billing';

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

export interface SalesLine {
  lineTotal?: number;
  medicineId: string;
  qty: number;
  unitPrice: number;
  at: string;
  reference: string;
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
  medicine: Medicine | undefined;
}

export interface BatchValue {
  batch: Batch;
  medicine: Medicine | undefined;
  value: number;
}

export interface ExpiryCategoryRow {
  category: string;
  writeOffValue: number;
  writeOffUnits: number;
  atRiskValue: number;
  atRiskUnits: number;
}

export interface MovementRow {
  medicine: Medicine;
  units: number;
  velocity: number;
  daysCover: number | null;
  capital: number;
  band: MovementBand;
}

export interface MoneyTotals {
  revenue: number;
  cost: number;
  margin: number;
  marginPct: number;
  units: number;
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
  medicine: Medicine;
}

export interface ControlledRow extends ControlledEntry {
  medicine: Medicine | undefined;
  patient: Patient | undefined;
  doctorName: string;
}

export interface ControlledSummary {
  entries: number;
  dispensedUnits: number;
  returnedUnits: number;
  scheduleTwo: number;
}

export interface BatchMatch {
  batchNo: string;
  medicine: Medicine | undefined;
  units: number;
  locations: string[];
  soldUnits: number;
  expired: boolean;
  quarantined: boolean;
}

export interface RecallCustomer {
  patient: Patient | undefined;
  dispensedAt: string;
  dispenseNo: string;
  pharmacist: string;
  qty: number;
}

export interface RecallResult {
  batchNo: string;
  medicine: Medicine | undefined;
  batches: Batch[];
  shelfUnits: number;
  dispensedUnits: number;
  returnedUnits: number;
  customers: RecallCustomer[];
  returns: DispenseReturn[];
}

const MS_DAY = 86_400_000;

export interface ReportRange {
  start: number;
  end: number;
  days: number;
}

export function rangeForDays(days: ReportPeriod, now = Date.now()): ReportRange {
  return { start: now - days * MS_DAY, end: Number.POSITIVE_INFINITY, days };
}

export function rangeForDates(from: string, to: string): ReportRange | null {
  if (!from || !to) return null;
  const start = Date.parse(`${from}T00:00:00`);
  const end = Date.parse(`${to}T23:59:59.999`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return null;
  return { start, end, days: Math.max(1, Math.round((end - start + 1) / MS_DAY)) };
}

function rangeFor(days: ReportPeriod | 'all'): ReportRange {
  return days === 'all'
    ? { start: Number.NEGATIVE_INFINITY, end: Number.POSITIVE_INFINITY, days: 1 }
    : rangeForDays(days);
}

function inRange(iso: string, range: ReportRange): boolean {
  const at = Date.parse(iso);
  return Number.isFinite(at) && at >= range.start && at <= range.end;
}

function sumValues<T>(items: T[], pick: (item: T) => number): number {
  return items.reduce((total, item) => total + pick(item), 0);
}

function pct(margin: number, revenue: number): number {
  return revenue > 0 ? (margin / revenue) * 100 : 0;
}

@Injectable({ providedIn: 'root' })
export class ReportsStore {
  private readonly api = inject(ApiClient);
  readonly inventory = inject(InventoryStore);
  readonly dispensing = inject(DispensingStore);
  readonly billing = inject(BillingStore);

  async load(): Promise<void> {
    await Promise.all([this.inventory.load(), this.dispensing.load(), this.billing.load()]);
  }

  // Issued invoices are the financial sales ledger. Dispense records are stock
  // and clinical events, so adding them here would count billed sales twice.
  readonly salesLedger = computed<SalesLine[]>(() => {
    const lines: SalesLine[] = [];

    for (const invoice of this.billing.invoices()) {
      if (invoice.voidedAt) continue;
      for (const line of invoice.lines) {
        lines.push({
          medicineId: line.medicineId,
          qty: line.qty,
          unitPrice: line.unitPrice,
          ...(line.lineTotal === undefined ? {} : { lineTotal: line.lineTotal }),
          at: invoice.issuedAt,
          reference: invoice.number
        });
      }
    }

    return lines;
  });

  readonly expiredBatches = computed<BatchValue[]>(() =>
    this.inventory
      .batches()
      .filter((batch) => batch.qty > 0 && daysUntil(batch.expiry) < 0)
      .map((batch) => ({
        batch,
        medicine: this.inventory.medicineById(batch.medicineId),
        value: (this.inventory.medicineById(batch.medicineId)?.costPrice ?? 0) * batch.qty
      }))
      .sort((a, b) => b.value - a.value)
  );

  readonly atRiskBatches = computed<BatchValue[]>(() => this.riskBatches(30));

  readonly expiredValue = computed(() =>
    sumValues(this.expiredBatches(), (row) => row.value)
  );

  readonly atRiskValue = computed(() => sumValues(this.atRiskBatches(), (row) => row.value));

  readonly controlledRows = computed<ControlledRow[]>(() => {
    const rows = this.dispensing.controlledEntries().map((entry) => ({
      ...entry,
      medicine: this.inventory.medicineById(entry.medicineId),
      patient: this.dispensing.patientById(entry.patientId),
      doctorName: this.dispensing.doctorById(entry.doctorId)?.name ?? '—'
    }));

    return rows.sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
  });

  readonly soldBatchNumbers = computed(() => {
    const numbers = new Set<string>();
    for (const dispense of this.dispensing.dispenses()) {
      for (const line of dispense.lines) numbers.add(line.batchNo);
    }
    return [...numbers].sort();
  });

  readonly deadStockCapital = computed(() =>
    sumValues(
      this.movement(90).filter((row) => row.band === 'dead'),
      (row) => row.capital
    )
  );

  readonly deadStockCount = computed(
    () => this.movement(90).filter((row) => row.band === 'dead').length
  );

  readonly marginSummary90 = computed(() => this.totals(this.salesWithin(90)));

  riskBatches(days: number): BatchValue[] {
    return this.inventory
      .batches()
      .filter((batch) => {
        if (batch.qty <= 0) return false;
        const left = daysUntil(batch.expiry);
        return left >= 0 && left <= days;
      })
      .map((batch) => {
        const medicine = this.inventory.medicineById(batch.medicineId);
        return { batch, medicine, value: (medicine?.costPrice ?? 0) * batch.qty };
      })
      .sort((a, b) => a.batch.expiry.localeCompare(b.batch.expiry));
  }

  salesWithin(days: ReportPeriod | 'all'): SalesLine[] {
    return this.salesIn(rangeFor(days));
  }

  salesIn(range: ReportRange): SalesLine[] {
    return this.salesLedger().filter((line) => inRange(line.at, range));
  }

  salesFor(medicineId: string, days: ReportPeriod | 'all'): SalesLine[] {
    return this.salesWithin(days)
      .filter((line) => line.medicineId === medicineId)
      .sort((a, b) => b.at.localeCompare(a.at));
  }

  salesForIn(medicineId: string, range: ReportRange): SalesLine[] {
    return this.salesIn(range)
      .filter((line) => line.medicineId === medicineId)
      .sort((a, b) => b.at.localeCompare(a.at));
  }

  totals(lines: SalesLine[]): MoneyTotals {
    let revenue = 0;
    let cost = 0;
    let units = 0;

    for (const line of lines) {
      const medicine = this.inventory.medicineById(line.medicineId);
      revenue += (line.lineTotal ?? line.qty * line.unitPrice);
      cost += line.qty * (medicine?.costPrice ?? 0);
      units += line.qty;
    }

    const margin = revenue - cost;
    return { revenue, cost, margin, units, marginPct: pct(margin, revenue) };
  }

  movement(days: ReportPeriod): MovementRow[] {
    return this.movementIn(rangeForDays(days));
  }

  movementIn(range: ReportRange): MovementRow[] {
    const unitsSold = new Map<string, number>();

    for (const line of this.salesIn(range)) {
      unitsSold.set(line.medicineId, (unitsSold.get(line.medicineId) ?? 0) + line.qty);
    }

    const rank: Record<MovementBand, number> = { dead: 0, slow: 1, steady: 2, fast: 3 };

    return this.inventory
      .medicines()
      .map((medicine) => {
        const units = unitsSold.get(medicine.id) ?? 0;
        const velocity = units / range.days;
        const daysCover = units > 0 ? medicine.onHand / velocity : null;
        const band: MovementBand =
          units === 0
            ? 'dead'
            : (daysCover ?? Number.POSITIVE_INFINITY) < 30
              ? 'fast'
              : (daysCover ?? Number.POSITIVE_INFINITY) < 90
                ? 'steady'
                : 'slow';

        return {
          medicine,
          units,
          velocity,
          daysCover,
          capital: medicine.onHand * medicine.costPrice,
          band
        };
      })
      .sort((a, b) => rank[a.band] - rank[b.band] || b.capital - a.capital);
  }

  marginByCategory(days: ReportPeriod): CategoryMarginRow[] {
    const buckets = new Map<
      string,
      { revenue: number; cost: number; units: number; medicines: Set<string> }
    >();

    for (const line of this.salesWithin(days)) {
      const medicine = this.inventory.medicineById(line.medicineId);
      if (!medicine) continue;

      const bucket = buckets.get(medicine.category) ?? {
        revenue: 0,
        cost: 0,
        units: 0,
        medicines: new Set<string>()
      };
      bucket.revenue += (line.lineTotal ?? line.qty * line.unitPrice);
      bucket.cost += line.qty * medicine.costPrice;
      bucket.units += line.qty;
      bucket.medicines.add(medicine.id);
      buckets.set(medicine.category, bucket);
    }

    return [...buckets.entries()]
      .map(([category, bucket]) => {
        const margin = bucket.revenue - bucket.cost;
        return {
          category,
          revenue: bucket.revenue,
          cost: bucket.cost,
          margin,
          marginPct: pct(margin, bucket.revenue),
          units: bucket.units,
          medicines: bucket.medicines.size
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }

  marginSegments(days: ReportPeriod): SegmentMarginRow[] {
    const lines = this.salesWithin(days);
    const rx = lines.filter(
      (line) => this.inventory.medicineById(line.medicineId)?.schedule === 'Rx'
    );
    const otc = lines.filter(
      (line) => this.inventory.medicineById(line.medicineId)?.schedule === 'OTC'
    );

    return [
      {
        label: 'Prescription (Rx)',
        detail: 'Invoiced prescription medicines',
        ...this.totals(rx)
      },
      {
        label: 'Over the counter (OTC)',
        detail: 'Invoiced counter sales without a prescription',
        ...this.totals(otc)
      }
    ];
  }

  marginsFor(category: string, days: ReportPeriod): MedicineMarginRow[] {
    const buckets = new Map<string, { revenue: number; cost: number; units: number }>();

    for (const line of this.salesWithin(days)) {
      const medicine = this.inventory.medicineById(line.medicineId);
      if (!medicine || medicine.category !== category) continue;

      const bucket = buckets.get(medicine.id) ?? { revenue: 0, cost: 0, units: 0 };
      bucket.revenue += (line.lineTotal ?? line.qty * line.unitPrice);
      bucket.cost += line.qty * medicine.costPrice;
      bucket.units += line.qty;
      buckets.set(medicine.id, bucket);
    }

    return [...buckets.entries()]
      .map(([medicineId, bucket]) => {
        const medicine = this.inventory.medicineById(medicineId) as Medicine;
        const margin = bucket.revenue - bucket.cost;
        return {
          medicine,
          revenue: bucket.revenue,
          cost: bucket.cost,
          margin,
          marginPct: pct(margin, bucket.revenue),
          units: bucket.units
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }

  expiryWriteOffs(days: ReportPeriod | 'all'): ExpiryWriteOff[] {
    return this.expiryWriteOffsIn(rangeFor(days));
  }

  expiryWriteOffsIn(range: ReportRange): ExpiryWriteOff[] {
    return this.inventory
      .adjustments()
      .filter((item) => item.reason === 'Expired' && inRange(item.loggedAt, range))
      .map((item) => {
        const medicine = this.inventory.medicineById(item.medicineId);
        return {
          id: item.id,
          medicineId: item.medicineId,
          batchNo: item.batchNo,
          qty: item.qty,
          value: (medicine?.costPrice ?? 0) * item.qty,
          loggedAt: item.loggedAt,
          user: item.user,
          note: item.note,
          medicine
        };
      })
      .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
  }

  expiryByCategory(days: ReportPeriod | 'all'): ExpiryCategoryRow[] {
    return this.expiryByCategoryIn(rangeFor(days));
  }

  expiryByCategoryIn(range: ReportRange): ExpiryCategoryRow[] {
    const buckets = new Map<string, ExpiryCategoryRow>();
    const ensure = (category: string): ExpiryCategoryRow => {
      const bucket =
        buckets.get(category) ??
        { category, writeOffValue: 0, writeOffUnits: 0, atRiskValue: 0, atRiskUnits: 0 };
      buckets.set(category, bucket);
      return bucket;
    };

    for (const item of this.expiryWriteOffsIn(range)) {
      const bucket = ensure(item.medicine?.category ?? 'Unclassified');
      bucket.writeOffValue += item.value;
      bucket.writeOffUnits += item.qty;
    }

    for (const item of this.atRiskBatches()) {
      const bucket = ensure(item.medicine?.category ?? 'Unclassified');
      bucket.atRiskValue += item.value;
      bucket.atRiskUnits += item.batch.qty;
    }

    return [...buckets.values()]
      .filter((row) => row.writeOffValue > 0 || row.atRiskValue > 0)
      .sort(
        (a, b) => b.writeOffValue + b.atRiskValue - (a.writeOffValue + a.atRiskValue)
      );
  }

  controlledWithin(days: ReportPeriod | 'all'): ControlledRow[] {
    return this.controlledWithinRange(rangeFor(days));
  }

  controlledWithinRange(range: ReportRange): ControlledRow[] {
    return this.controlledRows().filter((row) => inRange(row.loggedAt, range));
  }

  controlledSummary(days: ReportPeriod | 'all'): ControlledSummary {
    return this.controlledSummaryFor(this.controlledWithin(days));
  }

  controlledSummaryFor(rows: ControlledRow[]): ControlledSummary {
    return {
      entries: rows.length,
      dispensedUnits: sumValues(
        rows.filter((row) => row.direction === 'Dispensed'),
        (row) => row.qty
      ),
      returnedUnits: sumValues(
        rows.filter((row) => row.direction === 'Returned'),
        (row) => row.qty
      ),
      scheduleTwo: rows.filter((row) => row.schedule === 'Schedule II').length
    };
  }

  batchMatches(query: string): BatchMatch[] {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];

    const groups = new Map<string, BatchMatch>();

    for (const batch of this.inventory.batches()) {
      const medicine = this.inventory.medicineById(batch.medicineId);
      const matches =
        batch.batchNo.toLowerCase().includes(needle) ||
        (medicine?.generic ?? '').toLowerCase().includes(needle) ||
        (medicine?.brand ?? '').toLowerCase().includes(needle);
      if (!matches) continue;

      const existing = groups.get(batch.batchNo);
      const match: BatchMatch =
        existing ??
        {
          batchNo: batch.batchNo,
          medicine,
          units: 0,
          locations: [],
          soldUnits: 0,
          expired: false,
          quarantined: true
        };

      match.units += batch.qty;
      if (batch.qty > 0 && !match.locations.includes(batch.location)) {
        match.locations.push(batch.location);
      }
      if (daysUntil(batch.expiry) < 0) match.expired = true;
      if (!batch.quarantined) match.quarantined = false;
      groups.set(batch.batchNo, match);
    }

    for (const match of groups.values()) {
      match.soldUnits = this.dispensedUnitsFor(match.batchNo);
    }

    return [...groups.values()].sort((a, b) => b.units - a.units);
  }

  recall(batchNo: string): RecallResult | undefined {
    const batches = this.inventory.batches().filter((batch) => batch.batchNo === batchNo);
    if (batches.length === 0) return undefined;

    const medicine = this.inventory.medicineById(batches[0].medicineId);
    const customers: RecallCustomer[] = [];

    for (const dispense of this.dispensing.dispenses()) {
      for (const line of dispense.lines) {
        if (line.batchNo !== batchNo) continue;
        customers.push({
          patient: this.dispensing.patientById(dispense.patientId),
          dispensedAt: dispense.dispensedAt,
          dispenseNo: dispense.number,
          pharmacist: dispense.pharmacist,
          qty: line.qty
        });
      }
    }

    customers.sort((a, b) => b.dispensedAt.localeCompare(a.dispensedAt));

    return {
      batchNo,
      medicine,
      batches,
      shelfUnits: sumValues(batches, (batch) => batch.qty),
      dispensedUnits: this.dispensedUnitsFor(batchNo),
      returnedUnits: sumValues(
        this.dispensing.returns().filter((item) => item.batchNo === batchNo),
        (item) => item.qty
      ),
      customers,
      returns: this.dispensing.returns().filter((item) => item.batchNo === batchNo)
    };
  }

  async quarantineBatch(batchNo: string): Promise<number> {
    const result = await firstValueFrom(this.api.post<QuarantineResultDto>(
      "reports/recall/" + encodeURIComponent(batchNo) + "/quarantine"
    ));
    await this.inventory.load();
    return result.batches;
  }

  private dispensedUnitsFor(batchNo: string): number {
    let units = 0;
    for (const dispense of this.dispensing.dispenses()) {
      for (const line of dispense.lines) {
        if (line.batchNo === batchNo) units += line.qty;
      }
    }
    return units;
  }
}
