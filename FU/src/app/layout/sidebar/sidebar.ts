import {
  afterNextRender,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Injector,
  Output,
  signal,
  viewChild,
  viewChildren
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LucideChevronDown, LucideLogOut, LucideUserRound } from '@lucide/angular';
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
    LucideLogOut,
    LucideUserRound
  ],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss'
})
export class SidebarComponent {
  private readonly settings = inject(SettingsStore);
  private readonly auth = inject(AuthStore);
  private readonly injector = inject(Injector);
  private readonly accountButton = viewChild<ElementRef<HTMLButtonElement>>('accountButton');
  private readonly accountItems = viewChildren<ElementRef<HTMLElement>>('accountItem');

  @Output() linkActivated = new EventEmitter<'main' | 'toggle'>();
  @Output() signOutRequested = new EventEmitter<void>();

  readonly user = this.settings.profile;
  readonly member = this.auth.currentMember;
  readonly menuOpen = signal(false);

  can(section: SectionKey): boolean {
    return this.auth.canAny(SECTION_PERMISSIONS[section]);
  }

  toggleMenu(): void {
    if (this.menuOpen()) this.closeMenu();
    else this.openMenu();
  }

  openMenu(event?: Event, focusLast = false): void {
    event?.preventDefault();
    this.menuOpen.set(true);
    afterNextRender(() => {
      if (!this.menuOpen()) return;
      this.accountItems().at(focusLast ? -1 : 0)?.nativeElement.focus();
    }, { injector: this.injector });
  }

  closeMenu(restoreFocus = true): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    if (restoreFocus) this.accountButton()?.nativeElement.focus();
  }

  openAccountSettings(): void {
    this.closeMenu();
    this.linkActivated.emit('toggle');
  }

  requestSignOut(): void {
    this.closeMenu();
    this.signOutRequested.emit();
  }

  onMenuKeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab' || event.key === 'Escape') {
      if (event.key === 'Escape') event.preventDefault();
      this.closeMenu();
      return;
    }

    const items = this.accountItems();
    const current = items.findIndex((item) => item.nativeElement === event.target);
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
        next = (current + 1) % items.length;
        break;
      case 'ArrowUp':
        next = (current - 1 + items.length) % items.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = items.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    items[next]?.nativeElement.focus();
  }
}
