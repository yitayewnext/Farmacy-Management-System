import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  LucideAlertTriangle,
  LucideCheck,
  LucideCoins,
  LucideSearch,
  LucideWallet
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { formatMoney, formatStamp } from '../../../core/inventory';
import { AuthStore } from '../../../core/auth';
import {
  CashShift,
  ShiftStatus,
  StaffMember,
  StaffStore,
  formatTime
} from '../../../core/staff';

type ShiftFilter = 'all' | ShiftStatus;

const STATUS_FILTERS: ShiftStatus[] = ['Open', 'Balanced', 'Variance'];

@Component({
  selector: 'app-staff-shifts',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideCheck,
    LucideCoins,
    LucideSearch,
    LucideWallet
  ],
  templateUrl: './shifts.html',
  styleUrl: './shifts.scss'
})
export class StaffShiftsComponent {
  readonly store = inject(StaffStore);
  readonly auth = inject(AuthStore);

  readonly query = signal('');
  readonly filter = signal<ShiftFilter>('all');
  readonly selectedId = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly opening = signal(false);
  readonly activeBranches = computed(() => this.store.branches().filter((branch) => branch.state === 'active'));

  readonly statusFilters = STATUS_FILTERS;
  readonly formatMoney = formatMoney;
  readonly formatStamp = formatStamp;
  readonly formatTime = formatTime;

  counted: number | null = null;
  openingFloat: number | null = 0;
  openingBranch = '';
  openingNote = '';
  note = '';
  reconcileError = false;

  readonly counts = computed<Record<ShiftFilter, number>>(() => {
    const counts: Record<ShiftFilter, number> = {
      all: 0,
      Open: 0,
      Balanced: 0,
      Variance: 0
    };
    for (const shift of this.store.shifts()) {
      counts.all += 1;
      counts[this.store.shiftStatus(shift)] += 1;
    }
    return counts;
  });

  readonly rows = computed<CashShift[]>(() => {
    const filter = this.filter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .shifts()
      .filter((shift) => {
        if (filter !== 'all' && this.store.shiftStatus(shift) !== filter) return false;
        if (!query) return true;
        const member = this.store.shiftStaff(shift);
        return [shift.number, shift.branch, this.staffName(shift), member?.code ?? '']
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  });

  constructor(private readonly route: ActivatedRoute) {
    if (this.auth.has('staff.manage')) void this.store.load();
    void this.store.loadShifts();
    let shiftId = this.route.snapshot.queryParamMap.get('shift');
    effect(() => {
      if (!shiftId) return;
      const shift = this.store.shifts().find((item) => item.id === shiftId);
      if (shift) {
        shiftId = null;
        this.select(shift);
      }
    });
  }

  get selectedShift(): CashShift | undefined {
    return this.selectedId()
      ? this.store.shifts().find((item) => item.id === this.selectedId())
      : undefined;
  }

  get selectedStaff(): StaffMember | undefined {
    const shift = this.selectedShift;
    return shift ? this.store.shiftStaff(shift) : undefined;
  }

  get expected(): number {
    const shift = this.selectedShift;
    return shift ? this.store.shiftExpected(shift) : 0;
  }

  get liveVariance(): number {
    return (this.counted ?? 0) - this.expected;
  }

  get toleranceBreach(): boolean {
    return Math.abs(this.liveVariance) > 20;
  }

  get selectedVariance(): number {
    const shift = this.selectedShift;
    return shift ? this.store.shiftVariance(shift) : 0;
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  setFilter(filter: ShiftFilter): void {
    this.filter.set(filter);
  }

  select(shift: CashShift): void {
    this.selectedId.set(shift.id);
    this.counted = shift.countedCash ?? this.store.shiftExpected(shift);
    this.note = '';
    this.reconcileError = false;
  }

  view(shift: CashShift): void {
    this.select(shift);
  }

  close(): void {
    this.selectedId.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  onCounted(value: number | null): void {
    this.counted = value;
    this.reconcileError = false;
  }

  async reconcile(): Promise<void> {
    const shift = this.selectedShift;
    if (!shift || !this.canClose(shift)) return;
    if (this.counted === null || !Number.isFinite(this.counted) || this.counted < 0) {
      this.reconcileError = true;
      return;
    }
    const closed = await this.store.reconcileShift(shift.id, this.counted, this.note);
    if (!closed) return;

    const variance = this.store.shiftVariance(closed);
    this.note = '';
    this.reconcileError = false;
    this.notice.set(
      `${closed.number} closed · counted ${formatMoney(
        closed.countedCash ?? 0
      )} · ${variance === 0 ? 'balanced' : this.signedMoney(variance) + ' variance'}`
    );
  }

  signedMoney(value: number): string {
    if (value === 0) return formatMoney(0);
    return `${value > 0 ? '+' : '−'}${formatMoney(Math.abs(value))}`;
  }

  staffName(shift: CashShift): string {
    return shift.staffName || this.store.shiftStaff(shift)?.name || 'Unknown cashier';
  }

  staffCode(shift: CashShift): string {
    return this.store.shiftStaff(shift)?.code ?? '';
  }

  canClose(shift: CashShift): boolean {
    return this.auth.has('drawer.manage') && !shift.closedAt
      && (this.auth.role() === 'Super Admin' || this.auth.user()?.id === shift.staffId);
  }

  openDrawer(): void {
    this.store.actionError.set('');
    this.openingBranch = this.auth.user()?.branchId ?? '';
    this.openingFloat = 0;
    this.openingNote = '';
    this.opening.set(true);
  }

  async openShift(): Promise<void> {
    if (!this.auth.has('drawer.manage') || this.openingFloat === null
      || !Number.isFinite(this.openingFloat) || this.openingFloat < 0) return;
    const shift = await this.store.openShift({
      branchId: this.openingBranch || null,
      openingFloat: this.openingFloat,
      note: this.openingNote.trim() || null
    });
    if (!shift) return;
    this.opening.set(false);
    this.notice.set(`${shift.number} opened.`);
    this.select(shift);
  }
}
