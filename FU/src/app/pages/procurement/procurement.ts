import { Component, computed } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  LucideBuilding2,
  LucideClipboardList,
  LucidePackageCheck,
  LucideRotateCcw
} from '@lucide/angular';
import {
  ProcurementStore
} from '../../core/procurement';
import { formatMoney } from '../../core/inventory';
import { inject } from '@angular/core';
import { InventoryStore } from '../../core/inventory';

@Component({
  selector: 'app-procurement',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    LucideBuilding2,
    LucideClipboardList,
    LucidePackageCheck,
    LucideRotateCcw
  ],
  templateUrl: './procurement.html',
  styleUrl: './procurement.scss'
})
export class ProcurementComponent {
  readonly formatMoney = formatMoney;

  readonly receiptUnits = computed(() =>
    this.store
      .receipts()
      .reduce((sum, receipt) => sum + this.store.receiptUnits(receipt), 0)
  );

  readonly receiptUnitsLabel = computed(() =>
    new Intl.NumberFormat('en-US').format(this.receiptUnits())
  );

  constructor(public store: ProcurementStore) {
    void store.load();
    void inject(InventoryStore).load();
  }
}
