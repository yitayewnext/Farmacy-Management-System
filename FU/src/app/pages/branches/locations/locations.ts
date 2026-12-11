import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, finalize, switchMap } from 'rxjs';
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
import type { BranchActionResult } from '../../../core/branches';
import { BranchDirectoryStore, type BranchLocation, type BranchLocationDraft } from '../../../core/branch-directory';
import { AuthStore } from '../../../core/auth';
import { ApiClient } from '../../../core/api/api-client';
import { ApiProblem } from '../../../core/api/api-problem';
import type { MedicineDto } from '../../../core/api/generated.models';
import { formatDate, formatMoney } from '../../../core/inventory';

type StateFilter = 'all' | 'active' | 'opening-soon' | 'paused';

interface Notice {
  message: string;
  tone: 'success' | 'danger';
}

@Component({
  selector: 'app-branches-locations',
  standalone: true,
  imports: [
    FormsModule,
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
  readonly store = inject(BranchDirectoryStore);
  private readonly auth = inject(AuthStore);
  private readonly api = inject(ApiClient);
  private readonly stockRequest = new Subject<string | null>();

  readonly filter = signal<StateFilter>('all');
  readonly query = signal('');
  readonly selectedId = signal<string | null>(null);

  readonly notice = signal<Notice | null>(null);
  readonly canManage = computed(() => this.auth.has('branches.manage'));

  readonly formOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);
  readonly formError = signal('');
  readonly draft = signal<BranchLocationDraft>(this.emptyDraft());

  readonly pauseOpen = signal(false);
  readonly stockRows = signal<MedicineDto[]>([]);
  readonly stockLoading = signal(false);
  readonly stockError = signal('');

  readonly formatMoney = formatMoney;
  readonly formatDate = formatDate;

  readonly rows = computed(() => {
    const filter = this.filter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .locations()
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
    () => this.store.locations().find((branch) => branch.id === this.selectedId()) ?? null
  );

  readonly canViewStock = computed(() => {
    const branch = this.selected();
    return !!branch && (this.auth.role() === 'Super Admin' || this.auth.user()?.branchId === branch.id);
  });

  readonly draftValid = computed(() => !!this.draft().name.trim() && !!this.draft().code.trim());

  constructor() {
    this.stockRequest.pipe(
      switchMap((branchId) => {
        this.stockRows.set([]);
        this.stockError.set('');
        if (!branchId) return EMPTY;
        this.stockLoading.set(true);
        return this.api.allPages<MedicineDto>('inventory/medicines', { params: { branchId } }).pipe(
          catchError((error: unknown) => {
            this.stockError.set(error instanceof ApiProblem ? error.message : 'Could not load branch stock.');
            return EMPTY;
          }),
          finalize(() => this.stockLoading.set(false))
        );
      }),
      takeUntilDestroyed()
    ).subscribe((items) => this.stockRows.set(items.filter((item) => item.batchCount > 0)));
  }

  get formTitle(): string {
    return this.editingId() ? 'Edit location' : 'Add location';
  }

  setFilter(filter: StateFilter): void {
    this.filter.set(filter);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  filterCount(filter: StateFilter): number {
    return this.store
      .locations()
      .filter((branch) => filter === 'all' || branch.state === filter).length;
  }

  openDetail(branch: BranchLocation): void {
    this.selectedId.set(branch.id);
    this.pauseOpen.set(false);
    this.reloadStock();
  }

  closeDetail(): void {
    this.selectedId.set(null);
    this.pauseOpen.set(false);
    this.stockRequest.next(null);
  }

  reloadStock(): void {
    this.stockRequest.next(this.canViewStock() ? this.selectedId() : null);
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

  openEdit(branch: BranchLocation): void {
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
      kind: branch.kind,
      state: branch.state
    });
    this.submitted.set(false);
    this.formError.set('');
    this.closeDetail();
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.submitted.set(false);
    this.formError.set('');
  }

  patchDraft(patch: Partial<BranchLocationDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...patch }));
  }

  async saveBranch(): Promise<void> {
    if (!this.canManage()) return;
    this.submitted.set(true);
    this.formError.set('');
    if (!this.draftValid()) return;

    const editingId = this.editingId();
    const result = editingId
      ? await this.store.updateBranch(editingId, this.draft())
      : await this.store.addBranch(this.draft());

    if (!result.ok) {
      this.formError.set(result.message);
      return;
    }

    this.formOpen.set(false);
    this.submitted.set(false);
    this.notice.set({ message: result.message, tone: 'success' });
    const location = this.store.locations().find((branch) => branch.id === result.branchId);
    if (location) this.openDetail(location);
    this.draft.set(this.emptyDraft());
  }

  startPause(): void {
    if (!this.canManage()) return;
    this.pauseOpen.set(true);
  }

  cancelPause(): void {
    this.pauseOpen.set(false);
  }

  async confirmPause(): Promise<void> {
    const branch = this.selected();
    if (!branch || !this.canManage()) return;
    this.applyState(await this.store.setBranchState(branch.id, 'paused'));
  }

  readonly confirmArchiveId = signal<string | null>(null);

  async archive(branch: BranchLocation): Promise<void> {
    if (!this.canManage()) return;
    if (this.confirmArchiveId() !== branch.id) {
      this.confirmArchiveId.set(branch.id);
      return;
    }
    this.confirmArchiveId.set(null);
    const result = await this.store.archiveBranch(branch.id);
    this.applyState(result);
    if (result.ok) this.closeDetail();
  }

  async resume(branch: BranchLocation): Promise<void> {
    if (!this.canManage()) return;
    this.applyState(await this.store.setBranchState(branch.id, 'active'));
  }

  units(stockUnits: number): string {
    return new Intl.NumberFormat('en-US').format(stockUnits);
  }

  stateLabel(branch: BranchLocation): string {
    if (branch.state === 'opening-soon') return 'Opening soon';
    if (branch.state === 'paused') return 'Paused';
    return 'Active';
  }

  stateTone(branch: BranchLocation): 'success' | 'warning' | 'neutral' {
    if (branch.state === 'opening-soon') return 'warning';
    if (branch.state === 'paused') return 'neutral';
    return 'success';
  }

  lineState(line: MedicineDto): 'out' | 'low' | 'ok' {
    if (line.stockState === 'out') return 'out';
    if (line.stockState === 'low') return 'low';
    return 'ok';
  }

  lineLabel(line: MedicineDto): string {
    const state = this.lineState(line);
    if (state === 'out') return 'Out';
    if (state === 'low') return 'Below par';
    return 'In stock';
  }

  lineTone(line: MedicineDto): 'danger' | 'warning' | 'success' {
    const state = this.lineState(line);
    if (state === 'out') return 'danger';
    if (state === 'low') return 'warning';
    return 'success';
  }

  private applyState(result: BranchActionResult): void {
    this.notice.set({ message: result.message, tone: result.ok ? 'success' : 'danger' });
    if (result.ok) {
      this.pauseOpen.set(false);
    }
  }

  private emptyDraft(): BranchLocationDraft {
    return {
      name: '',
      code: '',
      city: '',
      manager: '',
      phone: '',
      address: '',
      hours: '',
      licenceNo: '',
      licenceExpiry: '',
      kind: 'branch',
      state: 'active'
    };
  }
}
