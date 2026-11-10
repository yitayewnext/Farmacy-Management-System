import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LucideChevronDown } from '@lucide/angular';
import { BrandComponent } from '../../shared/components/brand/brand';
import { CURRENT_USER } from '../../core/user';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    BrandComponent,
    LucideChevronDown
  ],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss'
})
export class SidebarComponent {
  user = CURRENT_USER;

  items = [
    { label: 'Home', route: '/home', icon: 'home' },
    { label: 'Analytics', route: '/analytics', icon: 'analytics' },
    { label: 'Reports', route: '/reports', icon: 'reports' },
    { label: 'Setting', route: '/setting', icon: 'setting' }
  ];
}
