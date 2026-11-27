import { Injectable } from '@angular/core';

const RESPONSIVE_ATTR = 'data-responsive';

function headerLabel(th: HTMLTableCellElement): string {
  const text = (th.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text || (th.getAttribute('aria-label') ?? '').trim();
}

/** Mirrors column headers onto cells so stacked mobile rows keep their field names. */
export function labelTable(table: HTMLTableElement): boolean {
  const headers = Array.from(
    table.querySelectorAll<HTMLTableCellElement>('thead th')
  ).map(headerLabel);

  if (headers.length === 0 || !headers.some(Boolean)) return false;
  if (table.querySelector('tbody th')) return false;

  let labelled = false;

  for (const row of Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody tr'))) {
    Array.from(row.cells).forEach((cell, index) => {
      if (cell.tagName !== 'TD') return;

      const label = cell.colSpan > 1 ? '' : headers[index] ?? '';
      if (label) {
        if (cell.getAttribute('data-label') !== label) cell.setAttribute('data-label', label);
        labelled = true;
      } else if (cell.hasAttribute('data-label')) {
        cell.removeAttribute('data-label');
      }
    });
  }

  return labelled;
}

@Injectable({ providedIn: 'root' })
export class ResponsiveTables {
  private observer?: MutationObserver;
  private timer = 0;

  start(): void {
    if (typeof document === 'undefined' || this.observer) return;

    this.apply();
    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(document.body, { childList: true, subtree: true });
  }

  private schedule(): void {
    if (this.timer) return;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.apply();
    }, 0);
  }

  private apply(): void {
    for (const table of Array.from(
      document.querySelectorAll<HTMLTableElement>('table.inv-table')
    )) {
      if (labelTable(table)) table.setAttribute(RESPONSIVE_ATTR, 'true');
      else table.removeAttribute(RESPONSIVE_ATTR);
    }
  }
}
