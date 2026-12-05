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
import { SettingsStore } from '../../core/settings';
import { NotificationBellComponent } from '../notification-bell/notification-bell';
import { GlobalSearchComponent } from '../global-search/global-search';
import { DrawerHandle, DrawerStack } from '../../shared/components/drawer/drawer-stack';

type NavFocusTarget = 'toggle' | 'main' | null;

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    SidebarComponent,
    LucideBell,
    NotificationBellComponent,
    GlobalSearchComponent
  ],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.scss'
})
export class AdminLayoutComponent implements OnDestroy {
  private readonly settings = inject(SettingsStore);
  private readonly stack = inject(DrawerStack);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly narrow = window.matchMedia('(max-width: 860px)');
  private readonly navToggle = viewChild<ElementRef<HTMLButtonElement>>('navToggle');
  private readonly sidebar = viewChild(SidebarComponent, { read: ElementRef });
  private readonly shellContent = viewChild<ElementRef<HTMLElement>>('shellContent');

  readonly user = this.settings.profile;
  readonly navOpen = signal(false);

  private readonly handle: DrawerHandle = {
    panel: () => this.sidebar()?.nativeElement,
    dismiss: () => this.closeNav('toggle')
  };

  private readonly onViewportChange = (): void => {
    if (!this.narrow.matches) this.closeNav(null);
  };

  constructor() {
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

    this.navOpen.set(false);
    this.stack.unregister(this.handle);

    if (focusTarget === 'toggle') {
      this.navToggle()?.nativeElement.focus();
    } else if (focusTarget === 'main') {
      this.shellContent()?.nativeElement.focus();
    }
  }

  ngOnDestroy(): void {
    this.narrow.removeEventListener('change', this.onViewportChange);
    if (this.navOpen()) this.stack.unregister(this.handle);
  }
}
