import { Component } from '@angular/core';
import {
  LucideCalendar,
  LucideChartNoAxesColumnIncreasing,
  LucideChevronRight,
  LucideFileText,
  LucideUserRound
} from '@lucide/angular';
import { ButtonComponent } from '../../shared/components/button/button';
import { InputComponent } from '../../shared/components/input/input';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [
    ButtonComponent,
    InputComponent,
    LucideChevronRight,
    LucideUserRound,
    LucideFileText,
    LucideChartNoAxesColumnIncreasing,
    LucideCalendar
  ],
  templateUrl: './reports.html',
  styleUrl: './reports.scss'
})
export class ReportsComponent {
  from = '';
  to = '';
  extra = '';

  cards = [
    { title: 'Sales report', icon: 'sales' },
    { title: 'User report', icon: 'user' },
    { title: 'Sales report', icon: 'file' },
    { title: 'Sales report', icon: 'chart' }
  ];
}
