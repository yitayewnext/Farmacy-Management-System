import { Component, computed, inject } from '@angular/core';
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

  readonly auth = inject(AuthStore);

  readonly formatMoney = formatMoney;

  readonly overview = this.store.overview;
  readonly expiry = computed(() => this.overview()?.expiry ?? null);
  readonly margins = computed(() => this.overview()?.margins ?? null);
  readonly writeOffValue90 = computed(() => this.expiry()?.writeOffValue ?? 0);
  readonly shelfRiskCount = computed(() => {
    const expiry = this.expiry();
    return expiry ? expiry.expiredBatches.length + expiry.atRiskBatches.length : 0;
  });
  readonly marginPct = computed(() => `${(this.margins()?.totals.marginPct ?? 0).toFixed(1)}%`);

  constructor() {
    void this.store.loadOverview();
    if (this.auth.has('audit.export')) void this.audit.load();
  }
}
