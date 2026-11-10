import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LucideSearch } from '@lucide/angular';
import { SidebarComponent } from '../sidebar/sidebar';
import { CURRENT_USER } from '../../core/user';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent, LucideSearch],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.scss'
})
export class AdminLayoutComponent {
  user = CURRENT_USER;
}
