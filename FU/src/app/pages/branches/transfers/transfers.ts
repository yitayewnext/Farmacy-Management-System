import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  LucideArrowRightLeft,
  LucideCheck,
  LucideCircleAlert,
  LucideDownload,
  LucidePlus,
  LucidePrinter,
  LucideSearch,
  LucideTruck
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { downloadCsv } from '../../../core/csv';
import { DocumentAlign, DocumentService } from '../../../core/documents';
import {
  BranchActionResult,
  BranchesStore,
  StockTransfer,
  TRANSFER_CARRIERS,
  TRANSFER_STATUSES,
  TransferDraft,
  TransferLine,
  TransferStatus
} from '../../../core/branches';
import { formatDate, formatMoney, formatStamp } from '../../../core/inventory';

type TransferFilter = 'All' | TransferStatus;

interface Notice {
  message: string;
  tone: 'success' | 'danger';
}

@Component({
  selector: 'app-branches-transfers',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideArrowRightLeft,
    LucideTruck,
    LucideSearch,
    LucidePlus,
    LucideCheck,
    LucideCircleAlert,
    LucideDownload,
    LucidePrinter
  ],
  templateUrl: './transfers.html',
  styleUrl: './transfers.scss'
})
export class BranchesTransfersComponent {
  readonly store = inject(BranchesStore);
  private readonly documents = inject(DocumentService);
  private readonly route = inject(ActivatedRoute);

  readonly statuses = TRANSFER_STATUSES;
  readonly carriers = TRANSFER_CARRIERS;

  readonly filter = signal<TransferFilter>('All');
  readonly query = signal('');
  readonly notice = signal<Notice | null>(null);
  readonly selectedId = signal<string | null>(null);

  readonly formatMoney = formatMoney;
  readonly formatStamp = formatStamp;

  formOpen = false;
  submitted = false;
  formError = '';
  draft: TransferDraft = this.emptyDraft();

  constructor() {
    this.route.queryParamMap.subscribe((params) => {
      const transferId = params.get('transfer');
      const transfer = transferId
        ? this.store.transfers().find((item) => item.id === transferId)
        : undefined;
      if (transfer) this.openDetail(transfer);
    });
  }

  readonly rows = computed(() => {
    const filter = this.filter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .transfers()
      .filter((transfer) => filter === 'All' || transfer.status === filter)
      .filter((transfer) => {
        if (!query) return true;
        const medicines = transfer.lines
          .map((line) => this.store.medicineById(line.medicineId)?.brand ?? '')
          .join(' ');
        return [
          transfer.id,
          this.store.branchName(transfer.fromId),
          this.store.branchName(transfer.toId),
          transfer.carrier,
          transfer.note,
          medicines
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => b.id.localeCompare(a.id));
  });

  readonly statusCounts = computed(() => {
    const counts: Record<string, number> = { All: this.store.transfers().length };
    TRANSFER_STATUSES.forEach((status) => {
      counts[status] = this.store
        .transfers()
        .filter((transfer) => transfer.status === status).length;
    });
    return counts;
  });

  readonly selected = computed(
    () => this.store.transfers().find((transfer) => transfer.id === this.selectedId()) ?? null
  );

  get selectedSubtitle(): string {
    const transfer = this.selected();
    return transfer
      ? `${this.store.branchName(transfer.fromId)} to ${this.store.branchName(transfer.toId)}`
      : '';
  }

  setFilter(filter: TransferFilter): void {
    this.filter.set(filter);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  openDetail(transfer: StockTransfer): void {
    this.selectedId.set(transfer.id);
  }

  closeDetail(): void {
    this.selectedId.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  statusTone(
    status: TransferStatus
  ): 'neutral' | 'warning' | 'info' | 'primary' | 'success' | 'danger' {
    if (status === 'Requested') return 'warning';
    if (status === 'Approved') return 'info';
    if (status === 'In transit') return 'primary';
    if (status === 'Received') return 'success';
    return 'neutral';
  }

  updatedAt(transfer: StockTransfer): string {
    return formatStamp(
      transfer.receivedAt ??
        transfer.dispatchedAt ??
        transfer.approvedAt ??
        transfer.createdAt
    );
  }

  approve(transfer: StockTransfer): void {
    this.apply(this.store.approveTransfer(transfer.id));
  }

  dispatch(transfer: StockTransfer): void {
    this.apply(this.store.dispatchTransfer(transfer.id));
  }

  receive(transfer: StockTransfer): void {
    this.apply(this.store.receiveTransfer(transfer.id));
  }

  decline(transfer: StockTransfer): void {
    this.apply(this.store.declineTransfer(transfer.id));
  }

  openForm(): void {
    this.draft = this.emptyDraft();
    this.submitted = false;
    this.formError = '';
    this.formOpen = true;
  }

  closeForm(): void {
    this.formOpen = false;
  }

  addLine(): void {
    this.draft.lines = [
      ...this.draft.lines,
      { medicineId: this.store.medicines()[0]?.id ?? '', qty: 0 }
    ];
  }

  removeLine(index: number): void {
    this.draft.lines = this.draft.lines.filter((_, slot) => slot !== index);
  }

  availableInDraft(medicineId: string): number {
    return this.store.availableAt(this.draft.fromId, medicineId);
  }

  batchSummary(transfer: StockTransfer, line: TransferLine): string {
    return this.store
      .batchAllocations(transfer, line)
      .map((batch) => `${batch.batchNo} · ${batch.qty} units · exp ${formatDate(batch.expiry)}`)
      .join(' · ');
  }

  exportCsv(): void {
    downloadCsv(
      'stock-transfers.csv',
      [
        'Transfer',
        'From',
        'To',
        'Status',
        'Carrier',
        'Requested by',
        'Created',
        'Dispatched',
        'Received',
        'Units',
        'Value'
      ],
      this.rows().map((transfer) => [
        transfer.id,
        this.store.branchName(transfer.fromId),
        this.store.branchName(transfer.toId),
        transfer.status,
        transfer.carrier,
        transfer.requestedBy,
        formatStamp(transfer.createdAt),
        transfer.dispatchedAt ? formatStamp(transfer.dispatchedAt) : '',
        transfer.receivedAt ? formatStamp(transfer.receivedAt) : '',
        this.store.unitsIn(transfer.lines),
        this.store.valueOf(transfer.lines)
      ])
    );
  }

  printTransferNote(transfer: StockTransfer): void {
    const from = this.store.branchName(transfer.fromId);
    const to = this.store.branchName(transfer.toId);
    const rows = transfer.lines.map((line) => {
      const medicine = this.store.medicineById(line.medicineId);
      const cost = medicine?.costPrice ?? 0;
      return [
        medicine ? `${medicine.brand} · ${medicine.generic} ${medicine.strength}` : 'Unknown item',
        this.batchSummary(transfer, line) || '—',
        `${line.qty}`,
        formatMoney(cost),
        formatMoney(line.qty * cost)
      ];
    });
    const fields = [
      { label: 'Status', value: transfer.status },
      { label: 'Carrier', value: transfer.carrier },
      { label: 'Requested by', value: transfer.requestedBy },
      { label: 'Created', value: formatStamp(transfer.createdAt) },
      { label: 'Dispatched', value: transfer.dispatchedAt ? formatStamp(transfer.dispatchedAt) : '—' },
      { label: 'Received', value: transfer.receivedAt ? formatStamp(transfer.receivedAt) : '—' },
      { label: 'Units', value: `${this.store.unitsIn(transfer.lines)}` },
      { label: 'Value', value: formatMoney(this.store.valueOf(transfer.lines)) }
    ];
    if (transfer.approvedBy) fields.push({ label: 'Approved by', value: transfer.approvedBy });

    this.documents.print({
      kind: 'Transfer note',
      title: transfer.id,
      subtitle: `${from} → ${to}`,
      fields,
      sections: [
        {
          heading: 'Stock moved',
          table: {
            columns: ['Medicine', 'Batch identity', 'Qty', 'Unit cost', 'Value'],
            align: ['left', 'left', 'right', 'right', 'right'] as DocumentAlign[],
            rows,
            total: [
              'Total',
              '',
              `${this.store.unitsIn(transfer.lines)}`,
              '',
              formatMoney(this.store.valueOf(transfer.lines))
            ]
          }
        },
        ...(transfer.note ? [{ heading: 'Note', note: transfer.note }] : []),
        ...(transfer.declinedReason
          ? [{ heading: 'Declined', note: transfer.declinedReason }]
          : [])
      ],
      signatures: ['Dispatched by', 'Received by', 'Carrier'],
      footer: `Transfer ${transfer.id} · ${from} to ${to}.`
    });
  }

  saveTransfer(): void {
    this.submitted = true;
    this.formError = this.validateDraft();
    if (this.formError) return;

    const lines = this.draft.lines
      .filter((line) => line.qty > 0)
      .map((line) => ({ medicineId: line.medicineId, qty: Math.round(line.qty) }));

    const result = this.store.createTransfer({ ...this.draft, lines });
    if (!result.ok) {
      this.formError = result.message;
      return;
    }

    this.formOpen = false;
    this.submitted = false;
    this.formError = '';
    this.draft = this.emptyDraft();
    this.notice.set({ message: result.message, tone: 'success' });
  }

  private validateDraft(): string {
    if (this.draft.fromId === this.draft.toId) {
      return 'Choose two different locations for the transfer.';
    }
    if (!this.draft.lines.some((line) => line.qty > 0)) {
      return 'Add at least one medicine with a quantity above zero.';
    }

    for (const line of this.draft.lines) {
      if (line.qty <= 0) continue;
      const available = this.availableInDraft(line.medicineId);
      if (line.qty > available) {
        const medicine = this.store.medicineById(line.medicineId);
        return `${medicine?.brand ?? 'That item'} has only ${available} units at ${
          this.store.branchName(this.draft.fromId)
        }.`;
      }
    }

    return '';
  }

  private apply(result: BranchActionResult): void {
    this.notice.set({
      message: result.message,
      tone: result.ok ? 'success' : 'danger'
    });
  }

  private emptyDraft(): TransferDraft {
    const activeBranch = this.store.branchList().find((branch) => branch.state === 'active');
    return {
      fromId: this.store.warehouse()?.id ?? 'br-wh',
      toId: activeBranch?.id ?? 'br-01',
      carrier: TRANSFER_CARRIERS[0],
      note: '',
      lines: [{ medicineId: 'med-03', qty: 0 }]
    };
  }
}
