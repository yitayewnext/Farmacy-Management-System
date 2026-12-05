import {
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, map, of, switchMap, timer } from 'rxjs';
import { Router } from '@angular/router';
import { LucideSearch, LucideX } from '@lucide/angular';
import { GlobalSearchService, type SearchGroupKey, type SearchResult, type SearchGroup } from '../../core/search';

const MONOGRAMS: Record<SearchGroupKey, string> = {
  patients: 'PT',
  prescriptions: 'RX',
  medicines: 'MED',
  suppliers: 'SUP',
  orders: 'PO',
  invoices: 'INV',
  claims: 'CLM',
  accounts: 'ACC',
  transfers: 'TRF',
  requisitions: 'REQ'
};

@Component({
  selector: 'app-global-search',
  standalone: true,
  imports: [LucideSearch, LucideX],
  templateUrl: './global-search.html',
  styleUrl: './global-search.scss',
  host: {
    '(document:keydown)': 'onDocumentKeydown($event)',
    '(document:pointerdown)': 'onDocumentPointerDown($event)'
  }
})
export class GlobalSearchComponent {
  private readonly router = inject(Router);
  private readonly search = inject(GlobalSearchService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  readonly query = signal('');
  readonly panelOpen = signal(false);
  readonly activeIndex = signal(0);
  readonly ready = signal(false);

  readonly minLength = 2;
  readonly groups = signal<SearchGroup[]>([]);
  readonly searchError = signal(false);
  readonly flat = computed<SearchResult[]>(() =>
    this.groups().flatMap((group) => group.results)
  );
  readonly showHint = computed(() => this.query().trim().length < this.minLength);
  readonly noResults = computed(
    () => this.ready() && !this.showHint() && this.flat().length === 0
  );
  readonly activeDescendant = computed(() => {
    const result = this.flat()[this.activeIndex()];
    return result ? this.resultDomId(result) : null;
  });

  private focusToken = 0;

  constructor() {
    toObservable(this.query).pipe(
      switchMap((query) => {
        this.groups.set([]);
        this.ready.set(false);
        this.searchError.set(false);
        if (query.trim().length < this.minLength) return of({ groups: [], error: false });
        return timer(180).pipe(
          switchMap(() => this.search.search(query)),
          map((groups) => ({ groups, error: false })),
          catchError(() => of({ groups: [], error: true }))
        );
      }),
      takeUntilDestroyed()
    ).subscribe(({ groups, error }) => {
      this.groups.set(groups);
      this.searchError.set(error);
      this.ready.set(true);
    });
  }

  onInput(value: string): void {
    this.query.set(value);
    this.activeIndex.set(0);
    this.panelOpen.set(true);
  }

  onFocus(): void {
    this.panelOpen.set(true);
  }

  clear(): void {
    this.query.set('');
    this.activeIndex.set(0);
    this.panelOpen.set(false);
    this.focusField();
  }

  onKeydown(event: KeyboardEvent): void {
    const total = this.flat().length;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.panelOpen.set(true);
      if (total > 0) this.activeIndex.update((index) => (index + 1) % total);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.panelOpen.set(true);
      if (total > 0) this.activeIndex.update((index) => (index - 1 + total) % total);
      return;
    }

    if (event.key === 'Enter') {
      const result = this.flat()[this.activeIndex()];
      if (this.panelOpen() && result) {
        event.preventDefault();
        this.choose(result);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.panelOpen()) {
        this.panelOpen.set(false);
      } else if (this.query()) {
        this.query.set('');
        this.activeIndex.set(0);
      }
      return;
    }

    if (event.key === 'Tab') {
      this.panelOpen.set(false);
    }
  }

  onDocumentKeydown(event: KeyboardEvent): void {
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.focusField();
      return;
    }

    if (event.key === '/' && !modifier && !isTypingTarget(event.target)) {
      event.preventDefault();
      this.focusField();
    }
  }

  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.panelOpen.set(false);
    }
  }

  isActive(result: SearchResult): boolean {
    return this.flat()[this.activeIndex()] === result;
  }

  setActive(result: SearchResult): void {
    const index = this.flat().indexOf(result);
    if (index >= 0) this.activeIndex.set(index);
  }

  monogram(group: SearchGroupKey): string {
    return MONOGRAMS[group];
  }

  resultDomId(result: SearchResult): string {
    return `gsearch-${result.group}-${result.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  }

  choose(result: SearchResult): void {
    this.panelOpen.set(false);
    this.query.set('');
    this.activeIndex.set(0);
    this.field()?.nativeElement.blur();

    // The focus token makes a repeat pick of the same record emit a router event,
    // so an already-open page can switch to (or re-open) that record's drawer.
    this.router.navigate([result.url], {
      queryParams: { ...result.queryParams, focus: String(++this.focusToken) }
    });
  }

  private focusField(): void {
    const input = this.field()?.nativeElement;
    if (!input) return;
    this.panelOpen.set(true);
    input.focus();
    input.select();
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}
