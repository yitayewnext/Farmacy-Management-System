import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import {
  LucideBan,
  LucideDownload,
  LucidePrinter,
  LucideRadiation,
  LucideSearch,
  LucideShieldAlert
} from '@lucide/angular';
import { BadgeComponent, BadgeVariant } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { downloadCsv } from '../../../core/csv';
import { DocumentAlign, DocumentService } from '../../../core/documents';
import {
  BatchMatch,
  RecallCustomer,
  RecallResult,
  ReportsStore
} from '../../../core/reports';
import {
  Batch,
  ExpiryState,
  expiryHint,
  expiryState,
  formatDate,
  formatStamp
} from '../../../core/inventory';

@Component({
  selector: 'app-report-recall',
  standalone: true,
  imports: [
    BadgeComponent,
    ButtonComponent,
    LucideBan,
    LucideDownload,
    LucidePrinter,
    LucideRadiation,
    LucideSearch,
    LucideShieldAlert
  ],
  templateUrl: './recall.html',
  styleUrl: './recall.scss'
})
export class ReportRecallComponent {
  readonly store = inject(ReportsStore);
  private readonly documents = inject(DocumentService);

  readonly query = signal('');
  readonly selectedBatch = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;
  readonly expiryHint = expiryHint;

  readonly quickBatches = computed(() => this.store.soldBatchNumbers().slice(0, 10));

  readonly matches = computed<BatchMatch[]>(() =>
    this.query().trim() ? this.store.matches() : []
  );

  readonly recall = computed<RecallResult | undefined>(() => {
    const batchNo = this.selectedBatch();
    const result = this.store.recall();
    return batchNo && result?.batchNo === batchNo ? result : undefined;
  });

  constructor() {
    void this.store.loadSoldBatches();

    let timer: ReturnType<typeof setTimeout> | undefined;
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
    effect(() => {
      const query = this.query();
      clearTimeout(timer);
      timer = setTimeout(() => untracked(() => void this.store.searchBatches(query)), 250);
    });
    effect(() => {
      const batchNo = this.selectedBatch();
      untracked(() => void this.store.loadRecall(batchNo));
    });
  }

  readonly allQuarantined = computed(() => {
    const result = this.recall();
    return !!result && result.batches.length > 0 && result.batches.every((b) => b.quarantined);
  });

  readonly exposureUnits = computed(() => this.recall()?.exposureUnits ?? 0);

  setQuery(value: string): void {
    this.query.set(value);
    this.selectedBatch.set(null);
    this.notice.set(null);
  }

  search(batchNo: string): void {
    this.query.set(batchNo);
    this.selectedBatch.set(batchNo);
    this.notice.set(null);
  }

  trace(match: BatchMatch): void {
    this.selectedBatch.set(match.batchNo);
    this.notice.set(null);
  }

  clear(): void {
    this.query.set('');
    this.selectedBatch.set(null);
    this.notice.set(null);
  }

  async quarantine(): Promise<void> {
    const result = this.recall();
    if (!result) return;
    let count: number;
    try {
      count = await this.store.quarantineBatch(result.batchNo);
    } catch (error) {
      this.notice.set(error instanceof Error ? error.message : "Could not quarantine this batch.");
      return;
    }
    this.notice.set(
      `${count} shelf ${count === 1 ? 'batch' : 'batches'} of ${result.batchNo} quarantined.`
    );
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  exportCsv(): void {
    const result = this.recall();
    if (!result) return;
    downloadCsv(
      `recall-${result.batchNo}.csv`,
      ['Batch', 'Medicine', 'Patient', 'Patient code', 'Phone', 'Dispensed', 'Dispense', 'Pharmacist', 'Units'],
      result.customers.map((customer) => [
        result.batchNo,
        result.medicine?.brand ?? '',
        this.customerName(customer),
        customer.patient?.code ?? '',
        customer.patient?.phone ?? '',
        formatStamp(customer.dispensedAt),
        customer.dispenseNo,
        customer.pharmacist,
        customer.qty
      ])
    );
  }

  printRecallNotice(): void {
    const result = this.recall();
    if (!result) return;

    const shelfRows = result.batches.map((batch) => [
      batch.location,
      batch.batchNo,
      formatDate(batch.expiry),
      `${batch.qty}`,
      this.stateLabel(batch)
    ]);
    const customerRows = result.customers.map((customer) => [
      this.customerName(customer),
      customer.patient?.code ?? '—',
      customer.patient?.phone ?? '—',
      formatStamp(customer.dispensedAt),
      customer.dispenseNo,
      customer.pharmacist,
      `${customer.qty}`
    ]);
    const returnRows = result.returns.map((item) => [
      item.number,
      item.patientName,
      formatStamp(item.loggedAt),
      item.reason,
      item.disposition,
      `${item.qty}`
    ]);

    this.documents.print({
      kind: 'Recall notice',
      title: result.batchNo,
      subtitle: result.medicine
        ? `${result.medicine.brand} · ${result.medicine.generic} ${result.medicine.strength} ${result.medicine.form}`
        : 'Unknown medicine',
      fields: [
        { label: 'Batch', value: result.batchNo },
        { label: 'On shelf now', value: `${result.shelfUnits} units` },
        { label: 'Dispensed', value: `${result.dispensedUnits} units` },
        { label: 'Returned', value: `${result.returnedUnits} units` },
        { label: 'Total exposure', value: `${this.exposureUnits()} units` },
        { label: 'Affected patients', value: `${result.customers.length}` }
      ],
      sections: [
        {
          heading: 'Shelf stock',
          table: {
            columns: ['Location', 'Batch', 'Expires', 'On hand', 'State'],
            align: ['left', 'left', 'left', 'right', 'left'] as DocumentAlign[],
            rows: shelfRows
          }
        },
        {
          heading: 'Affected patients',
          table: {
            columns: ['Patient', 'Code', 'Contact', 'Dispensed', 'Dispense', 'Pharmacist', 'Units'],
            align: [
              'left',
              'left',
              'left',
              'left',
              'left',
              'left',
              'right'
            ] as DocumentAlign[],
            rows: customerRows
          },
          note:
            'Trace covers prescription dispensing records. Counter sales without a patient file cannot be linked to a customer.'
        },
        ...(returnRows.length > 0
          ? [
              {
                heading: 'Returns of this batch',
                table: {
                  columns: ['Return', 'Patient', 'Date', 'Reason', 'Disposition', 'Units'],
                  align: [
                    'left',
                    'left',
                    'left',
                    'left',
                    'left',
                    'right'
                  ] as DocumentAlign[],
                  rows: returnRows
                }
              }
            ]
          : []),
        {
          heading: 'Required action',
          note:
            'Quarantine all remaining shelf stock of this batch, notify every affected patient listed above, and record any returns against the batch.'
        }
      ],
      signatures: ['Pharmacist in charge', 'Quality officer', 'Operations manager'],
      footer: `Recall notice for batch ${result.batchNo}.`
    });
  }

  stateTone(state: ExpiryState): BadgeVariant {
    if (state === 'expired') return 'danger';
    if (state === 'critical') return 'warning';
    if (state === 'near') return 'info';
    if (state === 'quarantined') return 'neutral';
    return 'success';
  }

  stateLabel(batch: Batch): string {
    const state = expiryState(batch);
    if (state === 'quarantined') return 'Quarantined';
    if (state === 'expired') return 'Expired';
    if (state === 'critical') return 'Expiring';
    if (state === 'near') return 'Watch';
    return 'Healthy';
  }

  batchState(batch: Batch): ExpiryState {
    return expiryState(batch);
  }

  customerName(customer: RecallCustomer): string {
    return customer.patient?.name ?? 'Walk-in customer';
  }

  plural(count: number, singular: string, plural = `${singular}s`): string {
    return `${count} ${count === 1 ? singular : plural}`;
  }
}
