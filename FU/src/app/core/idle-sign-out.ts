import { DOCUMENT, DestroyRef, Injectable, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthStore } from './auth';
import { SESSION_EXPIRED_PARAM } from './api/api.interceptors';
import { SettingsStore } from './settings';

@Injectable()
export class IdleSignOut {
  private readonly auth = inject(AuthStore);
  private readonly settings = inject(SettingsStore);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private lastActivity = Date.now();

  constructor() {
    const view = this.document.defaultView;
    if (!view) return;

    const activityEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    const handleActivity = () => {
      if (!this.expireIfIdle()) this.lastActivity = Date.now();
    };
    const checkVisibility = () => {
      if (this.document.visibilityState === 'visible') this.expireIfIdle();
    };
    for (const event of activityEvents) {
      view.addEventListener(event, handleActivity, { capture: true, passive: true });
    }
    this.document.addEventListener('visibilitychange', checkVisibility);
    inject(DestroyRef).onDestroy(() => {
      for (const event of activityEvents) view.removeEventListener(event, handleActivity, true);
      this.document.removeEventListener('visibilitychange', checkVisibility);
    });

    effect((onCleanup) => {
      const timeout = this.settings.security().sessionTimeout * 60_000;
      let timer: number;
      const check = () => {
        if (this.expireIfIdle()) return;
        timer = view.setTimeout(check, this.lastActivity + timeout - Date.now());
      };
      check();
      onCleanup(() => view.clearTimeout(timer));
    });
  }

  private expireIfIdle(): boolean {
    if (Date.now() - this.lastActivity < this.settings.security().sessionTimeout * 60_000) {
      return false;
    }

    if (this.auth.hasSession()) {
      const returnUrl = this.router.url;
      this.auth.logout();
      void this.router.navigate(['/login'], {
        queryParams: { returnUrl, [SESSION_EXPIRED_PARAM]: '1' },
        replaceUrl: true
      });
    }
    return true;
  }
}
