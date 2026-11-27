import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  LucideBuilding2,
  LucideCheck,
  LucideCircleAlert,
  LucideMapPin,
  LucidePlus,
  LucideWarehouse
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  Branch,
  BranchActionResult,
  BranchDraft,
  BranchStockLine,
  BranchesStore
} from '../../../core/branches';
import { AuthStore } from '../../../core/auth';
import { Medicine, formatDate, formatMoney, isoDaysFromNow } from '../../../core/inventory';

type StateFilter = 'all' | 'active' | 'opening-soon' | 'paused';

interface ShortageRow {
  branch: Branch;
  line: BranchStockLine;
  medicine: Medicine | undefined;
  shortfall: number;
}

interface Notice {
  message: string;
  tone: 'success' | 'danger';
}

@Component({
  selector: 'app-branches-locations',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideBuilding2,
    LucideCheck,
    LucideCircleAlert,
    LucidePlus,
    LucideWarehouse,
    LucideMapPin
  ],
  templateUrl: './locations.html',
  styleUrl: './locations.scss'
})
export class BranchesLocationsComponent {
  readonly store = inject(BranchesStore);
  private readonly auth = inject(AuthStore);

  readonly filter = signal<StateFilter>('all');
  readonly query = signal('');
  readonly selectedId = signal<string | null>(null);

  readonly notice = signal<Notice | null>(null);
  readonly canManage = computed(() => this.auth.has('branches.manage'));

  readonly formOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);
  readonly formError = signal('');
  readonly draft = signal<BranchDraft>(this.emptyDraft());

  readonly pauseOpen = signal(false);
  readonly pauseReason = signal('');

  readonly formatMoney = formatMoney;
  readonly formatDate = formatDate;

  readonly rows = computed(() => {
    const filter = this.filter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .branches()
      .filter((branch) => filter === 'all' || branch.state === filter)
      .filter((branch) => {
        if (!query) return true;
        return [branch.name, branch.city, branch.manager, branch.code, branch.licenceNo]
          .join(' ')
          .toLowerCase()
          .includes(query);
      });
  });

  readonly selected = computed(
    () => this.store.branches().find((branch) => branch.id === this.selectedId()) ?? null
  );

  readonly stockRows = computed(() => {
    const branch = this.selected();
    if (!branch) return [];

    return [...this.store.stockLinesFor(branch.id)].sort((a, b) => {
      const aLow = a.onHand <= a.reorderMin ? 0 : 1;
      const bLow = b.onHand <= b.reorderMin ? 0 : 1;
      if (aLow !== bLow) return aLow - bLow;
      const aName = this.store.medicineById(a.medicineId)?.brand ?? '';
      const bName = this.store.medicineById(b.medicineId)?.brand ?? '';
      return aName.localeCompare(bName);
    });
  });

  readonly shortageRows = computed<ShortageRow[]>(() =>
    this.store
      .branchList()
      .flatMap((branch) =>
        this.store.lowStockLines(branch.id).map((line) => ({
          branch,
          line,
          medicine: this.store.medicineById(line.medicineId),
          shortfall: Math.max(line.reorderMin - line.onHand, 0)
        }))
      )
      .sort((a, b) => b.shortfall - a.shortfall)
  );

  readonly draftValid = computed(() => {
    const draft = this.draft();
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
    ].every((value) => value.trim().length > 0);
  });

  get formTitle(): string {
    return this.editingId() ? 'Edit location' : 'Add branch';
  }

  setFilter(filter: StateFilter): void {
    this.filter.set(filter);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  filterCount(filter: StateFilter): number {
    return this.store
      .branches()
      .filter((branch) => filter === 'all' || branch.state === filter).length;
  }

  openDetail(branch: Branch): void {
    this.selectedId.set(branch.id);
    this.pauseOpen.set(false);
    this.pauseReason.set('');
  }

  closeDetail(): void {
    this.selectedId.set(null);
    this.pauseOpen.set(false);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  openCreate(): void {
    if (!this.canManage()) return;
    this.editingId.set(null);
    this.draft.set(this.emptyDraft());
    this.submitted.set(false);
    this.formError.set('');
    this.formOpen.set(true);
  }

  openEdit(branch: Branch): void {
    if (!this.canManage()) return;
    this.editingId.set(branch.id);
    this.draft.set({
      name: branch.name,
      code: branch.code,
      city: branch.city,
      manager: branch.manager,
      phone: branch.phone,
      address: branch.address,
      hours: branch.hours,
      licenceNo: branch.licenceNo,
      licenceExpiry: branch.licenceExpiry.slice(0, 10),
      state: branch.state
    });
    this.submitted.set(false);
    this.formError.set('');
    this.selectedId.set(null);
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.submitted.set(false);
    this.formError.set('');
  }

  patchDraft(patch: Partial<BranchDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...patch }));
  }

  saveBranch(): void {
    if (!this.canManage()) return;
    this.submitted.set(true);
    this.formError.set('');
    if (!this.draftValid()) return;

    const editingId = this.editingId();
    const result = editingId
      ? this.store.updateBranch(editingId, this.draft())
      : this.store.addBranch(this.draft());

    if (!result.ok) {
      this.formError.set(result.message);
      return;
    }

    this.formOpen.set(false);
    this.submitted.set(false);
    this.notice.set({ message: result.message, tone: 'success' });
    if (result.branchId && !editingId) this.selectedId.set(result.branchId);
    this.draft.set(this.emptyDraft());
  }

  startPause(): void {
    if (!this.canManage()) return;
    this.pauseOpen.set(true);
    this.pauseReason.set('');
  }

  cancelPause(): void {
    this.pauseOpen.set(false);
    this.pauseReason.set('');
  }

  confirmPause(): void {
    const branch = this.selected();
    if (!branch) return;
    this.applyState(this.store.setBranchState(branch.id, 'paused', this.pauseReason()));
  }

  resume(branch: Branch): void {
    this.applyState(this.store.setBranchState(branch.id, 'active'));
  }

  lowCount(branchId: string): number {
    return this.store.lowStockLines(branchId).length;
  }

  units(branchId: string): string {
    return new Intl.NumberFormat('en-US').format(this.store.unitCountOf(branchId));
  }

  stateLabel(branch: Branch): string {
    if (branch.state === 'opening-soon') return 'Opening soon';
    if (branch.state === 'paused') return 'Paused';
    return 'Active';
  }

  stateTone(branch: Branch): 'success' | 'warning' | 'neutral' {
    if (branch.state === 'opening-soon') return 'warning';
    if (branch.state === 'paused') return 'neutral';
    return 'success';
  }

  lineState(line: BranchStockLine): 'out' | 'low' | 'ok' {
    if (line.onHand <= 0) return 'out';
    if (line.onHand <= line.reorderMin) return 'low';
    return 'ok';
  }

  lineLabel(line: BranchStockLine): string {
    const state = this.lineState(line);
    if (state === 'out') return 'Out';
    if (state === 'low') return 'Below par';
    return 'In stock';
  }

  lineTone(line: BranchStockLine): 'danger' | 'warning' | 'success' {
    const state = this.lineState(line);
    if (state === 'out') return 'danger';
    if (state === 'low') return 'warning';
    return 'success';
  }

  batchSummary(line: BranchStockLine): string {
    const batches = line.batches.filter((batch) => batch.qty > 0);
    if (batches.length === 0) return 'No batch on record';
    const next = [...batches].sort((a, b) => a.expiry.localeCompare(b.expiry))[0];
    return `${batches.length} batch${batches.length === 1 ? '' : 'es'} · next ${next.batchNo} exp ${formatDate(next.expiry)}`;
  }

  private applyState(result: BranchActionResult): void {
    this.notice.set({ message: result.message, tone: result.ok ? 'success' : 'danger' });
    if (result.ok) {
      this.pauseOpen.set(false);
      this.pauseReason.set('');
    }
  }

  private emptyDraft(): BranchDraft {
    return {
      name: '',
      code: '',
      city: '',
      manager: '',
      phone: '',
      address: '',
      hours: '08:00 – 20:00',
      licenceNo: '',
      licenceExpiry: isoDaysFromNow(365),
      state: 'active'
    };
  }
}
