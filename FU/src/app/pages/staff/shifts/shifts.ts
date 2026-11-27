import { Component, computed, inject, signal } from '@angular/core';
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

  readonly query = signal('');
  readonly filter = signal<ShiftFilter>('all');
  readonly selectedId = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly statusFilters = STATUS_FILTERS;
  readonly formatMoney = formatMoney;
  readonly formatStamp = formatStamp;
  readonly formatTime = formatTime;

  counted = 0;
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
        return [shift.number, shift.branch, member?.name ?? '', member?.code ?? '']
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  });

  constructor(private readonly route: ActivatedRoute) {
    const shiftId = this.route.snapshot.queryParamMap.get('shift');
    if (shiftId) {
      const shift = this.store.shifts().find((item) => item.id === shiftId);
      if (shift) this.select(shift);
    }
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
    return this.counted - this.expected;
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

  onCounted(value: number): void {
    this.counted = Math.max(0, Math.round(Number(value) || 0));
    this.reconcileError = false;
  }

  reconcile(): void {
    const shift = this.selectedShift;
    if (!shift) return;

    const closed = this.store.reconcileShift(shift.id, this.counted, this.note);
    if (!closed) {
      this.reconcileError = true;
      return;
    }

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
    return this.store.shiftStaff(shift)?.name ?? 'Unassigned';
  }

  staffCode(shift: CashShift): string {
    return this.store.shiftStaff(shift)?.code ?? 'No cashier';
  }
}
