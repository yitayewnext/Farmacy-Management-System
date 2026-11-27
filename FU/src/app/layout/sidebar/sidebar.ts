import { Component, EventEmitter, inject, Output, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { LucideChevronDown, LucideLogOut } from '@lucide/angular';
import { BrandComponent } from '../../shared/components/brand/brand';
import { SettingsStore } from '../../core/settings';
import { AuthStore } from '../../core/auth';
import { SECTION_PERMISSIONS, SectionKey } from '../../core/access';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    BrandComponent,
    LucideChevronDown,
    LucideLogOut
  ],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss'
})
export class SidebarComponent {
  private readonly settings = inject(SettingsStore);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  @Output() linkActivated = new EventEmitter<void>();

  readonly user = this.settings.profile;
  readonly member = this.auth.currentMember;
  readonly menuOpen = signal(false);

  can(section: SectionKey): boolean {
    return this.auth.canAny(SECTION_PERMISSIONS[section]);
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  logout(): void {
    this.closeMenu();
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
