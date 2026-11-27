import { Injectable } from '@angular/core';

export interface DrawerHandle {
  panel: () => HTMLElement | undefined;
  dismiss: () => void;
}

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

@Injectable({ providedIn: 'root' })
export class DrawerStack {
  private readonly entries: DrawerHandle[] = [];
  private previousOverflow = '';
  private listening = false;

  register(handle: DrawerHandle): void {
    this.entries.push(handle);

    if (this.entries.length === 1 && typeof document !== 'undefined') {
      this.previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }

    this.listen();
  }

  unregister(handle: DrawerHandle): void {
    const index = this.entries.lastIndexOf(handle);
    if (index >= 0) this.entries.splice(index, 1);

    if (this.entries.length === 0) {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = this.previousOverflow;
      }
      this.unlisten();
    }
  }

  private listen(): void {
    if (this.listening || typeof document === 'undefined') return;
    document.addEventListener('keydown', this.onKeyDown, true);
    this.listening = true;
  }

  private unlisten(): void {
    if (!this.listening || typeof document === 'undefined') return;
    document.removeEventListener('keydown', this.onKeyDown, true);
    this.listening = false;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const top = this.entries[this.entries.length - 1];
    if (!top) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      top.dismiss();
      return;
    }

    if (event.key === 'Tab') this.trapTab(event, top.panel());
  };

  private trapTab(event: KeyboardEvent, panel: HTMLElement | undefined): void {
    if (!panel) return;

    const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (element) =>
        element.getAttribute('aria-hidden') !== 'true' &&
        (element.offsetWidth > 0 ||
          element.offsetHeight > 0 ||
          element === document.activeElement)
    );

    if (focusable.length === 0) {
      event.preventDefault();
      panel.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (!active || !panel.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
