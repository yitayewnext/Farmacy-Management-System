import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  LucideCreditCard,
  LucideReceipt,
  LucideShieldCheck,
  LucideWallet
} from '@lucide/angular';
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

  constructor(public store: BillingStore) {}
}
