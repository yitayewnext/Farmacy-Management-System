import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiProblem } from '../../../core/api/api-problem';
import { mockWorkspace } from '../../../core/testing/mock-workspace';
import type { Prescription } from '../../../core/dispensing';
import { BillingInvoicesComponent } from '../../../pages/billing/invoices/invoices';
import { DispensingPrescriptionsComponent } from '../../../pages/dispensing/prescriptions/prescriptions';

const PRODUCTS: Record<string, object> = {
  '111': { id: 'para', brand: 'Panadol', generic: 'Paracetamol', strength: '500 mg', schedule: 'OTC', unitPrice: 2 },
  '222': { id: 'amox', brand: '', generic: 'Amoxicillin', strength: '500 mg', schedule: 'RX', unitPrice: 4 },
  '333': { id: 'ors', brand: 'ORS', generic: 'Salts', strength: '', schedule: 'OTC', unitPrice: 1, unitsPerPack: 10 }
};

function open<T>(component: Type<T>, lookup?: (code: string) => Observable<unknown>) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const { api } = mockWorkspace();
  api.get.mockImplementation((path: string, options?: { params: { code: string } }) => {
    if (path !== 'inventory/medicines/by-barcode') return of([]);
    const code = options!.params.code;
    if (lookup) return lookup(code);
    return PRODUCTS[code] ? of({ medicine: PRODUCTS[code] }) : throwError(() => new ApiProblem(404));
  });
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return { api, fixture, page: fixture.nativeElement as HTMLElement };
}

async function scan(fixture: ComponentFixture<unknown>, id: string, code: string) {
  const field = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#' + id)!;
  field.value = code;
  const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
  field.dispatchEvent(enter);
  await fixture.whenStable();
  expect(enter.defaultPrevented, 'Enter must not submit the form').toBe(true);
  expect(field.value).toBe('');
}

describe('Barcode scanning', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('adds sellable medicines to an invoice and refuses prescription medicines', async () => {
    const { fixture, page } = open(BillingInvoicesComponent);
    fixture.componentInstance.openNew();
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();

    await scan(fixture, 'invoice-scan', '111');
    await scan(fixture, 'invoice-scan', '111');
    expect(page.textContent).toContain('Panadol: quantity 2.');
    await scan(fixture, 'invoice-scan', '333');
    expect(page.textContent).toContain('ORS: quantity 1, sold by base unit.');
    await scan(fixture, 'invoice-scan', '222');
    expect(page.textContent).toContain('Amoxicillin needs a prescription');
    await scan(fixture, 'invoice-scan', '999');
    expect(page.textContent).toContain('No active medicine has the code 999.');

    expect(fixture.componentInstance.draft.lines).toEqual([
      { medicineId: 'para', qty: 2 }, { medicineId: 'ors', qty: 1 }
    ]);
    expect(page.querySelectorAll('.bill-item')).toHaveLength(2);
  });

  it('keeps every scan, in order, when the server is slower than the scanner', async () => {
    const first = new Subject<unknown>();
    const { fixture } = open(BillingInvoicesComponent, (code) =>
      code === '111' ? first : of({ medicine: PRODUCTS[code] }));
    fixture.componentInstance.openNew();
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();

    await scan(fixture, 'invoice-scan', '111');
    await scan(fixture, 'invoice-scan', '333');
    expect(fixture.componentInstance.draft.lines).toEqual([{ medicineId: '', qty: 1 }]);
    first.next({ medicine: PRODUCTS['111'] });
    first.complete();
    expect(fixture.componentInstance.draft.lines.map((line) => line.medicineId)).toEqual(['para', 'ors']);
  });

  it('builds a prescription by scanning or by hand, with each medicine once', async () => {
    const { fixture, page } = open(DispensingPrescriptionsComponent);
    fixture.componentInstance.openLog();
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();

    Array.from(page.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Add item')!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.draft.lines).toEqual([{ medicineId: '', qty: 1, instruction: '' }]);

    await scan(fixture, 'rx-scan', '222');
    await scan(fixture, 'rx-scan', '222');
    expect(page.textContent).toContain('Amoxicillin is already on this prescription.');
    expect(fixture.componentInstance.draft.lines).toEqual([{ medicineId: 'amox', qty: 1, instruction: '' }]);
    expect(page.querySelectorAll('.disp-line')).toHaveLength(1);
  });

  it('redraws the form around the field when the answer arrives later', async () => {
    const answer = new Subject<unknown>();
    const { fixture, page } = open(DispensingPrescriptionsComponent, () => answer);
    fixture.componentInstance.openLog();
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();

    await scan(fixture, 'rx-scan', '111');
    expect(page.querySelectorAll('.disp-line')).toHaveLength(0);
    answer.next({ medicine: PRODUCTS['111'] });
    answer.complete();
    await fixture.whenStable();
    expect(page.querySelectorAll('.disp-line')).toHaveLength(1);
  });

  it('checks packs against the prescription being released', async () => {
    const { fixture, page } = open(DispensingPrescriptionsComponent);
    const line = { instruction: '', dispensedQty: 0 };
    await fixture.componentInstance.openDispense({
      id: 'rx-1', number: 'RX-1', patientId: 'p', doctorId: 'd', issuedAt: '2026-12-01', status: 'pending', note: '',
      lines: [
        { ...line, id: 'l1', medicineId: 'amox', qty: 10 },
        { ...line, id: 'l2', medicineId: 'para', qty: 5, dispensedQty: 5 }
      ]
    } as unknown as Prescription);
    await fixture.whenStable();

    await scan(fixture, 'dispense-scan', '333');
    expect(page.textContent).toContain('ORS is not due on this prescription. Do not release it.');
    await scan(fixture, 'dispense-scan', '111');
    expect(page.textContent).toContain('Panadol 500 mg is not due');
    expect([...fixture.componentInstance.scanned()]).toEqual([]);
    await scan(fixture, 'dispense-scan', '222');
    expect(page.textContent).toContain('Amoxicillin 500 mg matches the prescription.');
    expect([...fixture.componentInstance.scanned()]).toEqual(['amox']);
  });
});
