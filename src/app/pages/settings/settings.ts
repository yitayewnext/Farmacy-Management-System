import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import {
  LucideBell,
  LucideChevronRight,
  LucideCircleHelp,
  LucideLogOut,
  LucideShield,
  LucideUser
} from '@lucide/angular';
import { CURRENT_USER } from '../../core/user';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    LucideUser,
    LucideBell,
    LucideShield,
    LucideCircleHelp,
    LucideChevronRight,
    LucideLogOut
  ],
  templateUrl: './settings.html',
  styleUrl: './settings.scss'
})
export class SettingsComponent {
  private readonly router = inject(Router);
  user = CURRENT_USER;

  items = [
    {
      title: 'Account Setting',
      subtitle: 'Update your personal information',
      icon: 'user'
    },
    {
      title: 'Notification Setting',
      subtitle: 'Manage your notifications',
      icon: 'bell'
    },
    {
      title: 'Privacy & Security',
      subtitle: 'Control your data and security',
      icon: 'shield'
    },
    {
      title: 'Help & Support',
      subtitle: 'Get help or contact us',
      icon: 'help'
    }
  ];

  logout(): void {
    this.router.navigateByUrl('/login');
  }
}
