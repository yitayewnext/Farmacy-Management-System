import { ChangeDetectorRef, Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, concatMap, map, of } from 'rxjs';
import { ApiProblem } from '../../../core/api/api-problem';
import { InventoryStore, type Medicine } from '../../../core/inventory';

export interface ScanResult {
  ok: boolean;
  message: string;
}

/**
 * A field for a barcode scanner, which types the code and presses Enter. Codes are looked up one at a time
 * and in order, so scanning faster than the server answers loses nothing.
 */
@Component({
  selector: 'app-scan-input',
  template: `
    <div class="inv-field inv-field--full">
      <label [for]="fieldId()">Scan barcode</label>
      <input
        #field
        type="text"
        autocomplete="off"
        spellcheck="false"
        placeholder="Scan, or type a barcode or SKU and press Enter"
        [id]="fieldId()"
        (keydown.enter)="submit($event)"
      />
      <div role="status">
        @if (result(); as last) {
          <p class="inv-flash" [class.inv-flash--success]="last.ok" [class.inv-flash--danger]="!last.ok">
            {{ last.message }}
          </p>
        }
      </div>
    </div>
  `
})
export class ScanInputComponent {
  readonly fieldId = input.required<string>();
  /** Uses the medicine that was found, and says what happened. */
  readonly use = input.required<(medicine: Medicine) => ScanResult>();

  readonly result = signal<ScanResult | null>(null);

  private readonly inventory = inject(InventoryStore);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly codes = new Subject<string>();

  constructor() {
    const view = inject(ChangeDetectorRef);
    this.codes
      .pipe(
        concatMap((code) =>
          this.inventory.findByCode(code).pipe(
            map((medicine) => this.use()(medicine)),
            catchError((error: unknown) => of({ ok: false, message: this.failure(code, error) }))
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((result) => {
        this.result.set(result);
        // `use` changes the surrounding form, which a signal in this component alone would not redraw.
        view.markForCheck();
      });
  }

  submit(event: Event): void {
    // Enter would otherwise submit the form around this field.
    event.preventDefault();
    const field = this.field().nativeElement;
    const code = field.value.trim();
    field.value = '';
    if (code) this.codes.next(code);
  }

  private failure(code: string, error: unknown): string {
    return error instanceof ApiProblem && error.status === 404
      ? `No active medicine has the code ${code}.`
      : `Could not look up ${code}. Scan it again.`;
  }
}
