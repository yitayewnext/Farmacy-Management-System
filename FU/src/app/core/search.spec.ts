import { TestBed } from '@angular/core/testing';
import { AuthStore } from './auth';
import { GlobalSearchService } from './search';

function configure(canAny: () => boolean): GlobalSearchService {
  TestBed.configureTestingModule({
    providers: [{ provide: AuthStore, useValue: { canAny } }]
  });
  return TestBed.inject(GlobalSearchService);
}

describe('global search', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('finds a patient by phone and deep-links to the patient drawer', () => {
    const search = configure(() => true);

    const patients = search.search('912 880').find((group) => group.key === 'patients');

    expect(patients).toBeTruthy();
    expect(patients!.results[0].title).toBe('Dawit Mekonnen');
    expect(patients!.results[0].meta).toBe('P-1043');
    expect(patients!.results[0].url).toBe('/dispensing/patients');
    expect(patients!.results[0].queryParams).toEqual({ patient: 'pat-02' });
  });

  it('finds a medicine by SKU and links to its catalog detail', () => {
    const search = configure(() => true);

    const medicines = search.search('AMX-500-CAP').find((group) => group.key === 'medicines');

    expect(medicines).toBeTruthy();
    expect(medicines!.results[0].title).toBe('Amoxil 500 mg');
    expect(medicines!.results[0].url).toBe('/inventory/catalog');
    expect(medicines!.results[0].queryParams).toEqual({ medicine: 'med-01' });
  });

  it('ranks an exact document number above loose matches', () => {
    const search = configure(() => true);

    const invoices = search.search('INV-2026-0434').find((group) => group.key === 'invoices');

    expect(invoices).toBeTruthy();
    expect(invoices!.results[0].title).toBe('INV-2026-0434');
    expect(invoices!.results[0].queryParams).toEqual({ invoice: 'inv-10' });
    expect(invoices!.results[0].meta).toBe('Paid');
  });

  it('searches across record types in one query', () => {
    const search = configure(() => true);

    const keys = search.search('meron').map((group) => group.key);

    expect(keys).toContain('patients');
    expect(keys).toContain('accounts');
    expect(keys).toContain('invoices');
  });

  it('matches claims by policy and accounts by code', () => {
    const search = configure(() => true);

    expect(search.search('CLM-2026-0198').find((group) => group.key === 'claims')!.results[0].queryParams).toEqual({
      claim: 'clm-01'
    });
    expect(search.search('ACC-1001').find((group) => group.key === 'accounts')!.results[0].queryParams).toEqual({
      account: 'cus-01'
    });
  });

  it('matches suppliers by TIN and branch documents by number', () => {
    const search = configure(() => true);

    const suppliers = search.search('0004821371').find((group) => group.key === 'suppliers');
    expect(suppliers!.results[0].title).toBe('EPSA');
    expect(suppliers!.results[0].queryParams).toEqual({ supplier: 'sup-01' });

    const transfers = search.search('TR-2026-0413').find((group) => group.key === 'transfers');
    expect(transfers!.results[0].queryParams).toEqual({ transfer: 'TR-2026-0413' });

    const requisitions = search.search('RQ-2026-0189').find((group) => group.key === 'requisitions');
    expect(requisitions!.results[0].queryParams).toEqual({ requisition: 'RQ-2026-0189' });
  });

  it('ignores queries shorter than two characters and caps each group', () => {
    const search = configure(() => true);

    expect(search.search('')).toEqual([]);
    expect(search.search(' a ')).toEqual([]);

    for (const group of search.search('an')) {
      expect(group.results.length).toBeLessThanOrEqual(4);
      expect(group.results.length).toBeGreaterThan(0);
    }
  });

  it('hides record groups the signed-in role cannot open', () => {
    const search = configure(() => false);

    expect(search.search('amoxil')).toEqual([]);
  });
});
