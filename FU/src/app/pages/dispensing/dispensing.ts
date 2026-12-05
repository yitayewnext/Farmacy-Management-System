import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  LucideClipboardCheck,
  LucideClipboardList,
  LucideShieldAlert,
  LucideUndo2
} from '@lucide/angular';
import { DispensingStore } from '../../core/dispensing';
import { AuthStore } from '../../core/auth';
import { formatMoney } from '../../core/inventory';

@Component({
  selector: 'app-dispensing',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    LucideClipboardCheck,
    LucideClipboardList,
    LucideShieldAlert,
    LucideUndo2
  ],
  templateUrl: './dispensing.html',
  styleUrl: './dispensing.scss'
})
export class DispensingComponent {
  readonly auth = inject(AuthStore);
  readonly formatMoney = formatMoney;

  constructor(public store: DispensingStore) {
    void store.load();
    void store.inventory.load();
  }
}
