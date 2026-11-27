import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  LucideBuilding2,
  LucideClipboardList,
  LucideNetwork,
  LucideTruck
} from '@lucide/angular';
import { BranchesStore } from '../../core/branches';
import { formatMoney } from '../../core/inventory';

@Component({
  selector: 'app-branches',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    LucideBuilding2,
    LucideTruck,
    LucideClipboardList,
    LucideNetwork
  ],
  templateUrl: './branches.html',
  styleUrl: './branches.scss'
})
export class BranchesComponent {
  readonly store = inject(BranchesStore);

  readonly formatMoney = formatMoney;
}
