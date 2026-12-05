import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  LucideCalendar,
  LucideChartNoAxesColumnIncreasing,
  LucideClock,
  LucideCoins
} from '@lucide/angular';
import { ReportsStore } from '../../core/reports';
import { AuditStore } from '../../core/audit';
import { AuthStore } from '../../core/auth';
import { formatMoney } from '../../core/inventory';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    LucideCalendar,
    LucideClock,
    LucideCoins,
    LucideChartNoAxesColumnIncreasing
  ],
  templateUrl: './reports.html',
  styleUrl: './reports.scss'
})
export class ReportsComponent {
  readonly store = inject(ReportsStore);
  readonly audit = inject(AuditStore);

  constructor() {
    void this.store.load();
    void this.audit.load();
  }
  readonly auth = inject(AuthStore);

  readonly formatMoney = formatMoney;

  get writeOffValue90(): number {
    return this.store.expiryWriteOffs(90).reduce((total, row) => total + row.value, 0);
  }

  get marginPct(): string {
    return `${this.store.marginSummary90().marginPct.toFixed(1)}%`;
  }
}
