import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { ApiProblem } from '../../core/api/api-problem';
import { ApiSessionStore } from '../../core/api/api-session';
import type { BatchImportRow, ImportResultDto, MedicineRequest, PatientRequest } from '../../core/api/generated.models';
import { downloadCsv } from '../../core/csv';
import { readCsv } from '../../core/csv-reader';
import { DispensingStore } from '../../core/dispensing';
import { InventoryStore } from '../../core/inventory';
import { ButtonComponent } from '../../shared/components/button/button';

const imports = {
  catalog: {
    name: 'Medicine catalog', permission: 'drugs.add', route: 'import/medicines',
    fields: ['sku', 'generic', 'brand', 'form', 'strength', 'category', 'schedule', 'barcode', 'unitPrice', 'costPrice', 'reorderMin', 'reorderMax']
  },
  stock: {
    name: 'Opening stock', permission: 'grn.receive', route: 'import/batches',
    fields: ['sku', 'batchNo', 'expiry', 'quantity', 'unitCost', 'location']
  },
  patients: {
    name: 'Patient directory', permission: 'prescriptions.verify', route: 'import/patients',
    fields: ['name', 'age', 'sex', 'phone', 'allergies', 'conditions', 'notes']
  }
} as const;

type ImportKind = keyof typeof imports;
type ImportRequest = BatchImportRow | MedicineRequest | PatientRequest;
interface ImportRow {
  number: number;
  label: string;
  status: 'Ready' | 'Imported' | 'Rejected';
  message: string;
  request?: ImportRequest;
}

@Component({
  selector: 'app-data-import',
  imports: [FormsModule, ButtonComponent],
  templateUrl: './data-import.html',
  styles: ['section { display: grid; gap: 1rem; padding: 1rem; } table { width: 100%; text-align: left; } th, td { padding: .5rem; }']
})
export class DataImportComponent {
  private readonly api = inject(ApiClient);
  private readonly session = inject(ApiSessionStore);
  private readonly inventory = inject(InventoryStore);
  private readonly dispensing = inject(DispensingStore);
  readonly kinds = computed(() => (Object.keys(imports) as ImportKind[]).filter((kind) =>
    this.session.user()?.permissions.includes(imports[kind].permission)));
  readonly kind = signal<ImportKind | ''>('');
  readonly rows = signal<ImportRow[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly done = signal('');
  readonly ready = computed(() => this.rows().filter((row) => row.status === 'Ready').length);

  name(kind: ImportKind): string { return imports[kind].name; }

  choose(kind: ImportKind | '') {
    this.kind.set(kind);
    this.rows.set([]);
    this.error.set('');
    this.done.set('');
  }

  download(): void {
    const kind = this.kind();
    if (kind) downloadCsv('ffs-' + kind + '-import.csv', [...imports[kind].fields], []);
  }

  async inspect(event: Event): Promise<void> {
    const kind = this.kind();
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!kind || !file || this.busy()) return;

    this.rows.set([]);
    this.error.set('');
    this.done.set('');
    this.busy.set(true);
    try {
      if (file.size > 2_000_000) throw new Error('Select a CSV file smaller than 2 MB.');
      const [header, ...records] = readCsv(await file.text());
      const fields = [...imports[kind].fields];
      if (!header || header.length !== fields.length || fields.some((field) => !header.includes(field))) {
        throw new Error('Use the CSV template for this import type and keep its column names.');
      }
      if (records.length < 1 || records.length > 500) throw new Error('Include between 1 and 500 data rows.');
      const keys = new Set<string>();
      this.rows.set(records.map((values, index) => {
        const data = Object.fromEntries(header.map((field, position) => [field, values[position] ?? '']));
        const row: ImportRow = { number: index + 1, label: data['sku'] || data['name'], status: 'Ready', message: '' };
        try {
          if (values.length !== header.length) throw new Error('This row has a different number of columns.');
          const key = (kind === 'stock' ? data['sku'] + '/' + data['batchNo'] : data['sku'] || data['name'] + '/' + data['phone'] + '/' + data['age']).toLowerCase();
          if (keys.has(key)) throw new Error('This record appears earlier in the file.');
          row.request = this.request(kind, data);
          keys.add(key);
        } catch (error) {
          row.status = 'Rejected';
          row.message = error instanceof Error ? error.message : 'Invalid row.';
        }
        return row;
      }));
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not read the CSV file.');
    } finally {
      this.busy.set(false);
    }
  }

  /** Sends the ready rows in one call. The server saves all of them or none. */
  async upload(): Promise<void> {
    const kind = this.kind();
    const sent = this.rows().filter((row) => row.status === 'Ready');
    if (!kind || !sent.length || !this.kinds().includes(kind) || this.busy()) return;
    const user = this.session.user();
    this.busy.set(true);
    this.error.set('');
    try {
      const rows = sent.map((row) => row.request);
      await firstValueFrom(this.api.post<ImportResultDto>(
        imports[kind].route, kind === 'stock' ? { branchId: user?.branchId ?? null, rows } : { rows }));
      if (this.session.user()?.id !== user?.id) return;
      this.mark(new Map(sent.map((row) => [row.number, { status: 'Imported', message: '' }])));
      this.done.set(sent.length + (sent.length === 1 ? ' record imported.' : ' records imported.'));
      await (kind === 'patients' ? this.dispensing : this.inventory).load();
    } catch (error) {
      if (this.session.user()?.id === user?.id) this.refuse(sent, error);
    } finally {
      this.busy.set(false);
    }
  }

  private refuse(sent: ImportRow[], error: unknown): void {
    if (!(error instanceof ApiProblem) || error.status === null || error.status >= 500) {
      this.error.set('The server did not confirm the import. Import again: if it was saved, every row will be reported as already there.');
      return;
    }

    const refused = new Map<number, Partial<ImportRow>>();
    for (const problem of error.errors) {
      const row = sent[Number(/^rows\[(\d+)\]/.exec(problem.field)?.[1] ?? NaN)];
      if (!row) continue;
      const earlier = refused.get(row.number)?.message;
      refused.set(row.number, { status: 'Rejected', message: earlier ? earlier + ' ' + problem.message : problem.message });
    }
    this.mark(refused);
    this.error.set(refused.size
      ? 'Nothing was imported. Correct the rejected rows in the file and choose it again, or import the remaining rows without them.'
      : 'Nothing was imported. ' + (error.errors[0]?.message ?? error.message));
  }

  private mark(outcomes: Map<number, Partial<ImportRow>>): void {
    this.rows.update((rows) => rows.map((row) => ({ ...row, ...outcomes.get(row.number) })));
  }

  private request(kind: ImportKind, record: Record<string, string>): ImportRequest {
    const field = (name: string) => record[name] ?? '';
    const required = (name: string) => {
      const value = field(name);
      if (!value) throw new Error(name + ' is required.');
      return value;
    };
    const numeric = (name: string) => {
      const value = Number(field(name) || '0');
      if (!Number.isFinite(value) || value < 0) throw new Error(name + ' must be a nonnegative number.');
      return value;
    };
    const whole = (name: string) => {
      const value = numeric(name);
      if (!Number.isInteger(value)) throw new Error(name + ' must be a whole number.');
      return value;
    };
    const date = (name: string) => {
      const value = required(name);
      const parsed = new Date(value + 'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(value)) {
        throw new Error(name + ' must be a date written like 2027-01-31.');
      }
      return value;
    };
    if (kind === 'catalog') {
      return {
        sku: required('sku'), generic: required('generic'), brand: field('brand'),
        form: required('form'), strength: field('strength'),
        category: field('category'), schedule: required('schedule'), barcode: field('barcode'),
        unitPrice: numeric('unitPrice'), costPrice: numeric('costPrice'),
        reorderMin: whole('reorderMin'), reorderMax: whole('reorderMax'),
        unitsPerPack: null, packsPerBox: null, preferredSupplierId: null, controlledSchedule: '', leadTimeDays: 0, shelf: '', storage: ''
      };
    }
    if (kind === 'stock') {
      return {
        sku: required('sku'), batchNo: required('batchNo'), expiry: date('expiry'), quantity: whole('quantity'),
        unitCost: numeric('unitCost'), location: field('location')
      };
    }
    required('age');
    return {
      name: required('name'), age: whole('age'), sex: required('sex'),
      phone: field('phone'), notes: field('notes'),
      allergies: field('allergies').split('|').map((value) => value.trim()).filter(Boolean),
      conditions: field('conditions').split('|').map((value) => value.trim()).filter(Boolean)
    };
  }
}
