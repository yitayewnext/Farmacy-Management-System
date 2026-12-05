import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  LucideBadgeCheck,
  LucideClock,
  LucideUsers,
  LucideWallet
} from '@lucide/angular';
import { StaffStore } from '../../core/staff';
import { RegistrationStore } from '../../core/registrations';
import { formatMoney } from '../../core/inventory';

@Component({
  selector: 'app-staff',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    LucideUsers,
    LucideClock,
    LucideWallet,
    LucideBadgeCheck
  ],
  templateUrl: './staff.html',
  styleUrl: './staff.scss'
})
export class StaffComponent {
  readonly store = inject(StaffStore);
  readonly registrations = inject(RegistrationStore);
  readonly formatMoney = formatMoney;

  constructor() {
    this.registrations.load();
    void this.store.load();
    void this.store.loadShifts();
  }

  reload(): void {
    void this.store.load();
    void this.store.loadShifts();
  }
}
