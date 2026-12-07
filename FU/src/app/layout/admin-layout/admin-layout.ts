import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  Injector,
  OnDestroy,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { LucideBell } from '@lucide/angular';
import { SidebarComponent } from '../sidebar/sidebar';
import { AuthStore } from '../../core/auth';
import { SettingsStore } from '../../core/settings';
import { IdleSignOut } from '../../core/idle-sign-out';
import { NotificationBellComponent } from '../notification-bell/notification-bell';
import { GlobalSearchComponent } from '../global-search/global-search';
import { ButtonComponent } from '../../shared/components/button/button';
import { DrawerComponent } from '../../shared/components/drawer/drawer';
import { DrawerHandle, DrawerStack } from '../../shared/components/drawer/drawer-stack';

type NavFocusTarget = 'toggle' | 'main' | null;

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  providers: [IdleSignOut],
  imports: [
    RouterOutlet,
    RouterLink,
    SidebarComponent,
    LucideBell,
    NotificationBellComponent,
    GlobalSearchComponent,
    ButtonComponent,
    DrawerComponent
  ],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.scss'
})
export class AdminLayoutComponent implements OnDestroy {
  private readonly auth = inject(AuthStore);
  private readonly settings = inject(SettingsStore);
  private readonly stack = inject(DrawerStack);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly narrow = window.matchMedia('(max-width: 860px)');
  private readonly navToggle = viewChild<ElementRef<HTMLButtonElement>>('navToggle');
  private readonly sidebar = viewChild(SidebarComponent, { read: ElementRef });
  private readonly sidebarController = viewChild(SidebarComponent);
  private readonly shellContent = viewChild<ElementRef<HTMLElement>>('shellContent');

  readonly navOpen = signal(false);
  readonly signOutOpen = signal(false);

  private readonly handle: DrawerHandle = {
    panel: () => this.sidebar()?.nativeElement,
    dismiss: () => {
      const sidebar = this.sidebarController();
      if (sidebar?.menuOpen()) sidebar.closeMenu();
      else this.closeNav('toggle');
    }
  };

  private readonly onViewportChange = (): void => {
    if (!this.narrow.matches) this.closeNav(null);
  };

  constructor() {
    inject(IdleSignOut);
    this.narrow.addEventListener('change', this.onViewportChange);
    this.settings.load().pipe(takeUntilDestroyed()).subscribe();

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(() => this.closeNav('main'));
  }

  toggleNav(): void {
    if (this.navOpen()) {
      this.closeNav('toggle');
      return;
    }

    this.navOpen.set(true);
    this.stack.register(this.handle);

    afterNextRender(
      () => {
        if (!this.navOpen()) return;
        const panel = this.sidebar()?.nativeElement as HTMLElement | undefined;
        const target = panel?.querySelector<HTMLElement>(
          '.sidebar__nav a[href], .sidebar__nav button'
        );
        target?.focus();
      },
      { injector: this.injector }
    );
  }

  closeNav(focusTarget: NavFocusTarget): void {
    if (!this.navOpen()) return;

    this.sidebarController()?.closeMenu(false);
    this.navOpen.set(false);
    this.stack.unregister(this.handle);

    if (focusTarget === 'toggle') {
      this.navToggle()?.nativeElement.focus();
    } else if (focusTarget === 'main') {
      this.shellContent()?.nativeElement.focus();
    }
  }

  openSignOut(): void {
    this.closeNav('toggle');
    this.signOutOpen.set(true);
  }

  confirmSignOut(): void {
    this.signOutOpen.set(false);
    this.auth.logout();
    void this.router.navigateByUrl('/login');
  }

  ngOnDestroy(): void {
    this.narrow.removeEventListener('change', this.onViewportChange);
    if (this.navOpen()) this.stack.unregister(this.handle);
  }
}
