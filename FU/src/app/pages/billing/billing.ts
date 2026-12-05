import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  LucideCreditCard,
  LucideReceipt,
  LucideShieldCheck,
  LucideWallet
} from '@lucide/angular';
import { ApiSessionStore } from '../../core/api/api-session';
import { BillingStore } from '../../core/billing';
import { DayCloseStore } from '../../core/day-close';
import { formatMoney } from '../../core/inventory';

@Component({
  selector: 'app-billing',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    LucideCreditCard,
    LucideReceipt,
    LucideShieldCheck,
    LucideWallet
  ],
  templateUrl: './billing.html',
  styleUrl: './billing.scss'
})
export class BillingComponent {
  readonly formatMoney = formatMoney;
  readonly close = inject(DayCloseStore);
  private readonly session = inject(ApiSessionStore);
  readonly financeAllowed = computed(() => this.session.user()?.permissions.includes("reports.financial"));

  constructor(public store: BillingStore) {
    void store.load();
    void store.inventory.load();
    void this.close.load();
  }
}
