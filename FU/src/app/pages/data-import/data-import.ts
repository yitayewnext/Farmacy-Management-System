import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { ApiProblem } from '../../core/api/api-problem';
import { ApiSessionStore } from '../../core/api/api-session';
import type { CreateBatchRequest, CreateMedicineRequest, PatientRequest } from '../../core/api/generated.models';
import { downloadCsv } from '../../core/csv';
import { readCsv } from '../../core/csv-reader';
import { InventoryStore } from '../../core/inventory';
import { ButtonComponent } from '../../shared/components/button/button';

const imports = {
  catalog: {
    name: 'Medicine catalog', permission: 'drugs.add', route: 'inventory/medicines',
    fields: ['sku', 'generic', 'brand', 'form', 'strength', 'category', 'schedule', 'barcode', 'unitPrice', 'costPrice', 'reorderMin', 'reorderMax']
  },
  stock: {
    name: 'Opening stock', permission: 'grn.receive', route: 'inventory/batches',
    fields: ['sku', 'batchNo', 'expiry', 'quantity', 'unitCost', 'location']
  },
  patients: {
    name: 'Patient directory', permission: 'prescriptions.verify', route: 'dispensing/patients',
    fields: ['name', 'age', 'sex', 'phone', 'allergies', 'conditions', 'notes']
  }
} as const;

type ImportKind = keyof typeof imports;
type ImportRequest = CreateBatchRequest | CreateMedicineRequest | PatientRequest;
interface ImportRow {
  number: number;
  label: string;
  status: 'Ready' | 'Imported' | 'Rejected' | 'Verify';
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
  readonly kinds = computed(() => (Object.keys(imports) as ImportKind[]).filter((kind) =>
    this.session.user()?.permissions.includes(imports[kind].permission)));
  readonly kind = signal<ImportKind | ''>('');
  readonly rows = signal<ImportRow[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly ready = computed(() => this.rows().filter((row) => row.status === 'Ready').length);

  name(kind: ImportKind): string { return imports[kind].name; }

  choose(kind: ImportKind | '') {
    this.kind.set(kind);
    this.rows.set([]);
    this.error.set('');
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
    this.busy.set(true);
    try {
      if (file.size > 2_000_000) throw new Error('Select a CSV file smaller than 2 MB.');
      const [header, ...records] = readCsv(await file.text());
      const fields = [...imports[kind].fields];
      if (!header || header.length !== fields.length || fields.some((field) => !header.includes(field))) {
        throw new Error('Use the CSV template for this import type and keep its column names.');
      }
      if (records.length < 1 || records.length > 500) throw new Error('Include between 1 and 500 data rows.');
      if (kind === 'stock') {
        await this.inventory.load();
        if (this.inventory.error()) throw new Error(this.inventory.error());
      }
      const keys = new Set<string>();
      this.rows.set(records.map((values, index) => {
        const data = Object.fromEntries(header.map((field, position) => [field, values[position] ?? '']));
        const row: ImportRow = { number: index + 1, label: data['sku'] || data['name'], status: 'Ready', message: '' };
        try {
          if (values.length !== header.length) throw new Error('This row has a different number of columns.');
          const key = (kind === 'stock' ? data['sku'] + '/' + data['batchNo'] : data['sku'] || data['name'] + '/' + data['phone']).toLowerCase();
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

  async upload(): Promise<void> {
    const kind = this.kind();
    if (!kind || !this.kinds().includes(kind) || this.busy()) return;
    const userId = this.session.user()?.id;
    this.busy.set(true);
    let refreshStock = false;
    try {
      for (const row of this.rows().filter((item) => item.status === 'Ready')) {
        if (this.session.user()?.id !== userId) break;
        let outcome: Partial<ImportRow>;
        try {
          await firstValueFrom(this.api.post(imports[kind].route, row.request));
          outcome = { status: 'Imported', message: '' };
          refreshStock ||= kind !== 'patients';
        } catch (error) {
          const certain = error instanceof ApiProblem && error.status !== null && error.status >= 400 && error.status < 500;
          outcome = {
            status: certain ? 'Rejected' : 'Verify',
            message: certain ? error.errors[0]?.message ?? error.message : 'Check whether this record was saved before retrying.'
          };
        }
        this.rows.update((rows) => rows.map((item) => item.number === row.number ? { ...item, ...outcome } : item));
      }
      if (refreshStock && this.session.user()?.id === userId) await this.inventory.load();
    } finally {
      this.busy.set(false);
    }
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
    if (kind === 'catalog') {
      return {
        sku: required('sku'), generic: required('generic'), brand: field('brand'),
        form: required('form'), strength: field('strength'),
        category: field('category'), schedule: required('schedule'), barcode: field('barcode'),
        unitPrice: numeric('unitPrice'), costPrice: numeric('costPrice'),
        reorderMin: numeric('reorderMin'), reorderMax: numeric('reorderMax'),
        unitsPerPack: null, packsPerBox: null, openingStock: null, preferredSupplierId: null, controlledSchedule: '', leadTimeDays: 0, shelf: '', storage: ''
      };
    }
    if (kind === 'stock') {
      const sku = required('sku').toLowerCase();
      const medicine = this.inventory.medicines().find((item) => item.sku.toLowerCase() === sku);
      if (!medicine) throw new Error('Import the medicine with this SKU first.');
      return {
        medicineId: medicine.id, quantityUnit: null, branchId: this.session.user()?.branchId ?? null,
        batchNo: required('batchNo'), expiry: required('expiry'), quantity: numeric('quantity'),
        unitCost: numeric('unitCost'), location: field('location'), supplierId: null, note: 'Opening stock CSV import'
      };
    }
    return {
      name: required('name'), age: numeric('age'), sex: required('sex'),
      phone: field('phone'), notes: field('notes'),
      allergies: field('allergies').split('|').map((value) => value.trim()).filter(Boolean),
      conditions: field('conditions').split('|').map((value) => value.trim()).filter(Boolean)
    };
  }
}
