import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiProblem } from '../../core/api/api-problem';
import { mockWorkspace } from '../../core/testing/mock-workspace';
import { DataImportComponent } from './data-import';

const STOCK = 'sku,batchNo,expiry,quantity,unitCost,location\n';

async function choose(kind: 'stock' | 'patients', csv: string) {
  const { api } = mockWorkspace();
  const fixture = TestBed.createComponent(DataImportComponent);
  const component = fixture.componentInstance;
  component.choose(kind);
  await component.inspect({
    target: { files: [new File([csv], 'rows.csv')], value: 'rows.csv' }
  } as unknown as Event);
  const statuses = () => component.rows().map((row) => row.status);
  return { api, component, statuses };
}

describe('DataImportComponent', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('checks dates and whole numbers, then sends the good rows in one call', async () => {
    const { api, component, statuses } = await choose('stock', STOCK +
      'A,1,2027-01-31,10,2.5,S1\nA,2,31/01/2027,10,1,\nA,3,2027-02-30,10,1,\nA,4,2027-01-31,1.5,1,\nA,1,2027-01-31,1,1,\nB,1,2027-01-31,5,1,');
    expect(statuses()).toEqual(['Ready', 'Rejected', 'Rejected', 'Rejected', 'Rejected', 'Ready']);

    api.post.mockReturnValue(of({ imported: 2 }));
    await component.upload();

    expect(api.post).toHaveBeenCalledTimes(1);
    const [path, body] = api.post.mock.calls[0];
    expect(path).toBe('import/batches');
    expect(body.branchId).toBe('branch-bole');
    expect(body.rows).toEqual([
      { sku: 'A', batchNo: '1', expiry: '2027-01-31', quantity: 10, unitCost: 2.5, location: 'S1' },
      { sku: 'B', batchNo: '1', expiry: '2027-01-31', quantity: 5, unitCost: 1, location: '' }
    ]);
    expect(statuses()).toEqual(['Imported', 'Rejected', 'Rejected', 'Rejected', 'Rejected', 'Imported']);
    expect(component.done()).toBe('2 records imported.');
  });

  it('marks the rows the server refused and keeps the others ready', async () => {
    const { api, component, statuses } = await choose('stock', STOCK +
      'bad,1,nonsense,1,1,\nA,1,2027-01-31,1,1,\nB,1,2027-01-31,1,1,');
    api.post.mockReturnValue(throwError(() => new ApiProblem(400, [
      { field: 'rows[1].sku', message: 'Import the medicine with this SKU first.', code: null }
    ])));
    await component.upload();

    expect(statuses()).toEqual(['Rejected', 'Ready', 'Rejected']);
    expect(component.rows()[2].message).toBe('Import the medicine with this SKU first.');
    expect(component.error()).toContain('Nothing was imported.');

    api.post.mockReturnValue(of({ imported: 1 }));
    await component.upload();
    expect(api.post.mock.calls[1][1].rows).toHaveLength(1);
    expect(statuses()).toEqual(['Rejected', 'Imported', 'Rejected']);
  });

  it('does not claim a result when the connection is lost', async () => {
    const { api, component, statuses } = await choose('patients',
      'name,age,sex,phone,allergies,conditions,notes\nAbebe,40,Male,0911,Penicillin|Sulfa,,\nSara,,Female,,,,');
    api.post.mockReturnValue(throwError(() => new ApiProblem(null)));
    await component.upload();

    expect(api.post.mock.calls[0][1].rows[0].allergies).toEqual(['Penicillin', 'Sulfa']);
    expect(statuses()).toEqual(['Ready', 'Rejected']);
    expect(component.error()).toContain('did not confirm');
  });
});
