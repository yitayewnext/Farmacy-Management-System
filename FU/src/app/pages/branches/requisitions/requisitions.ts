import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  LucideCheck,
  LucideCircleAlert,
  LucideClipboardList,
  LucidePlus,
  LucideSearch
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  BranchActionResult,
  BranchesStore,
  Requisition,
  REQUISITION_STATUSES,
  RequisitionDraft,
  RequisitionStatus,
  RequisitionUrgency
} from '../../../core/branches';
import { formatStamp } from '../../../core/inventory';

type RequisitionFilter = 'All' | RequisitionStatus;

interface Notice {
  message: string;
  tone: 'success' | 'danger';
}

interface RequisitionShortage {
  medicineId: string;
  medicine: string;
  requested: number;
  available: number;
}

@Component({
  selector: 'app-branches-requisitions',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideClipboardList,
    LucideSearch,
    LucidePlus,
    LucideCheck,
    LucideCircleAlert
  ],
  templateUrl: './requisitions.html',
  styleUrl: './requisitions.scss'
})
export class BranchesRequisitionsComponent {
  readonly store = inject(BranchesStore);
  private readonly route = inject(ActivatedRoute);

  readonly statuses = REQUISITION_STATUSES;

  readonly filter = signal<RequisitionFilter>('All');
  readonly query = signal('');
  readonly notice = signal<Notice | null>(null);
  readonly selectedId = signal<string | null>(null);

  readonly formatStamp = formatStamp;

  formOpen = false;
  submitted = false;
  formError = '';
  draft: RequisitionDraft = this.emptyDraft();

  constructor() {
    this.route.queryParamMap.subscribe((params) => {
      const requisitionId = params.get('requisition');
      const requisition = requisitionId
        ? this.store.requisitions().find((item) => item.id === requisitionId)
        : undefined;
      if (requisition) this.openDetail(requisition);
    });
  }

  readonly rows = computed(() => {
    const filter = this.filter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .requisitions()
      .filter((requisition) => filter === 'All' || requisition.status === filter)
      .filter((requisition) => {
        if (!query) return true;
        const medicines = requisition.lines
          .map((line) => this.store.medicineById(line.medicineId)?.brand ?? '')
          .join(' ');
        return [
          requisition.id,
          this.store.branchName(requisition.branchId),
          requisition.requestedBy,
          requisition.note,
          medicines
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => b.id.localeCompare(a.id));
  });

  readonly statusCounts = computed(() => {
    const counts: Record<string, number> = { All: this.store.requisitions().length };
    REQUISITION_STATUSES.forEach((status) => {
      counts[status] = this.store
        .requisitions()
        .filter((requisition) => requisition.status === status).length;
    });
    return counts;
  });

  readonly selected = computed(
    () =>
      this.store.requisitions().find((requisition) => requisition.id === this.selectedId()) ??
      null
  );

  get selectedBranch(): string {
    const requisition = this.selected();
    return requisition ? this.store.branchName(requisition.branchId) : '';
  }

  setFilter(filter: RequisitionFilter): void {
    this.filter.set(filter);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  openDetail(requisition: Requisition): void {
    this.selectedId.set(requisition.id);
  }

  closeDetail(): void {
    this.selectedId.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  statusTone(
    status: RequisitionStatus
  ): 'warning' | 'info' | 'success' | 'neutral' | 'danger' {
    if (status === 'Pending') return 'warning';
    if (status === 'Approved') return 'info';
    if (status === 'Fulfilled') return 'success';
    return 'neutral';
  }

  urgencyTone(urgency: RequisitionUrgency): 'warning' | 'neutral' {
    return urgency === 'Urgent' ? 'warning' : 'neutral';
  }

  availableFromWarehouse(medicineId: string): number {
    return this.store.availableAt('br-wh', medicineId);
  }

  shortageLines(requisition: Requisition): RequisitionShortage[] {
    return requisition.lines
      .filter((line) => line.qty > this.availableFromWarehouse(line.medicineId))
      .map((line) => ({
        medicineId: line.medicineId,
        medicine: this.store.medicineById(line.medicineId)?.brand ?? 'Unknown item',
        requested: line.qty,
        available: this.availableFromWarehouse(line.medicineId)
      }));
  }

  lineCovered(qty: number, medicineId: string): boolean {
    return qty <= this.availableFromWarehouse(medicineId);
  }

  approve(requisition: Requisition): void {
    this.apply(this.store.approveRequisition(requisition.id));
  }

  reject(requisition: Requisition): void {
    this.apply(this.store.rejectRequisition(requisition.id));
  }

  fulfil(requisition: Requisition): void {
    this.apply(this.store.fulfilRequisition(requisition.id));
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

  saveRequisition(): void {
    this.submitted = true;
    this.formError = this.validateDraft();
    if (this.formError) return;

    const lines = this.draft.lines
      .filter((line) => line.qty > 0)
      .map((line) => ({ medicineId: line.medicineId, qty: Math.round(line.qty) }));

    const result = this.store.createRequisition({ ...this.draft, lines });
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
    if (!this.draft.branchId) {
      return 'Select the branch that needs stock.';
    }
    if (!this.draft.lines.some((line) => line.qty > 0)) {
      return 'Add at least one medicine with a quantity above zero.';
    }
    return '';
  }

  private apply(result: BranchActionResult): void {
    this.notice.set({
      message: result.message,
      tone: result.ok ? 'success' : 'danger'
    });
  }

  private emptyDraft(): RequisitionDraft {
    const activeBranch = this.store.branchList().find((branch) => branch.state === 'active');
    return {
      branchId: activeBranch?.id ?? '',
      urgency: 'Routine',
      note: '',
      lines: [{ medicineId: 'med-03', qty: 0 }]
    };
  }
}
