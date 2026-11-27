import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  LucideBuilding2,
  LucideCheck,
  LucideClipboardList,
  LucidePlus,
  LucideSearch
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { formatMoney, formatPrice } from '../../../core/inventory';
import {
  PAYMENT_TERMS,
  ProcurementStore,
  Supplier,
  SupplierDraft
} from '../../../core/procurement';

type StatusFilter = 'all' | 'active' | 'on-hold';

@Component({
  selector: 'app-procurement-suppliers',
  standalone: true,
  imports: [
    FormsModule,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideBuilding2,
    LucideCheck,
    LucideClipboardList,
    LucidePlus,
    LucideSearch
  ],
  templateUrl: './suppliers.html',
  styleUrl: './suppliers.scss'
})
export class ProcurementSuppliersComponent {
  readonly query = signal('');
  readonly statusFilter = signal<StatusFilter>('all');
  readonly selected = signal<Supplier | null>(null);
  readonly notice = signal<string | null>(null);

  readonly terms = PAYMENT_TERMS;
  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;

  addOpen = false;
  addSubmitted = false;
  editingId: string | null = null;
  saveError: string | null = null;
  draft: SupplierDraft;

  get editing(): boolean {
    return !!this.editingId;
  }

  constructor(
    public store: ProcurementStore,
    private readonly router: Router,
    private readonly route: ActivatedRoute
  ) {
    this.draft = this.emptyDraft();

    this.route.queryParamMap.subscribe((params) => {
      const supplierId = params.get('supplier');
      const supplier = supplierId ? this.store.supplierById(supplierId) : undefined;
      if (supplier) this.selected.set(supplier);
    });
  }

  readonly rows = computed<Supplier[]>(() => {
    const query = this.query().trim().toLowerCase();
    const filter = this.statusFilter();

    return this.store.suppliers().filter((supplier) => {
      if (filter !== 'all' && supplier.status !== filter) return false;
      if (!query) return true;
      return [
        supplier.name,
        supplier.contactPerson,
        supplier.email,
        supplier.phone,
        supplier.tin,
        supplier.address
      ]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  });

  creditPercent(supplier: Supplier): number {
    if (supplier.creditLimit <= 0) return 0;
    return Math.min(100, Math.round((supplier.creditUsed / supplier.creditLimit) * 100));
  }

  setStatusFilter(filter: StatusFilter): void {
    this.statusFilter.set(filter);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  statusLabel(supplier: Supplier): string {
    return supplier.status === 'active' ? 'Active' : 'On hold';
  }

  view(supplier: Supplier): void {
    this.selected.set(supplier);
  }

  close(): void {
    this.selected.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  openAdd(): void {
    this.editingId = null;
    this.saveError = null;
    this.draft = this.emptyDraft();
    this.addSubmitted = false;
    this.addOpen = true;
  }

  openEdit(supplier: Supplier): void {
    this.editingId = supplier.id;
    this.saveError = null;
    this.draft = {
      name: supplier.name,
      contactPerson: supplier.contactPerson,
      phone: supplier.phone,
      email: supplier.email,
      address: supplier.address,
      tin: supplier.tin === '—' ? '' : supplier.tin,
      terms: supplier.terms,
      creditLimit: supplier.creditLimit,
      paymentMethod: supplier.paymentMethod,
      leadTimeDays: supplier.leadTimeDays,
      notes: supplier.notes
    };
    this.addSubmitted = false;
    this.selected.set(null);
    this.addOpen = true;
  }

  closeAdd(): void {
    this.addOpen = false;
    this.editingId = null;
    this.addSubmitted = false;
    this.saveError = null;
  }

  get draftValid(): boolean {
    return (
      this.draft.name.trim().length > 0 &&
      this.draft.contactPerson.trim().length > 0 &&
      this.draft.phone.trim().length > 0
    );
  }

  saveSupplier(): void {
    if (!this.draftValid) {
      this.addSubmitted = true;
      return;
    }

    const editingId = this.editingId;
    const previous = editingId ? this.store.supplierById(editingId) : undefined;
    const supplier = editingId
      ? this.store.updateSupplier(editingId, this.draft)
      : this.store.addSupplier(this.draft);

    if (!supplier) {
      this.saveError = editingId
        ? 'Another supplier already uses that trading name.'
        : 'The supplier could not be saved.';
      return;
    }

    this.addOpen = false;
    this.addSubmitted = false;
    this.editingId = null;
    this.saveError = null;
    this.draft = this.emptyDraft();

    const renamed = !!previous && previous.name !== supplier.name;
    this.notice.set(
      editingId
        ? `${supplier.name} updated${renamed ? ' — linked medicines now point at the new trading name' : ''}.`
        : `${supplier.name} added to the supplier register.`
    );
    this.selected.set(supplier);
  }

  toggleHold(supplier: Supplier): void {
    this.store.toggleSupplierHold(supplier.id);
    const updated = this.store.supplierById(supplier.id);
    if (updated) this.selected.set(updated);
    this.notice.set(
      `${supplier.name} ${
        supplier.status === 'active' ? 'put on hold' : 'reactivated'
      }.`
    );
  }

  startOrder(supplier: Supplier): void {
    this.close();
    this.router.navigate(['/procurement/purchase-orders'], {
      queryParams: { supplier: supplier.id, new: 1 }
    });
  }

  catalogNames(supplier: Supplier): string {
    const names = this.store
      .catalogFor(supplier.id)
      .map((medicine) => medicine.brand);
    return names.length > 0 ? names.join(', ') : 'No catalog items linked yet';
  }

  private emptyDraft(): SupplierDraft {
    return {
      name: '',
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      tin: '',
      terms: 'Net 30',
      creditLimit: 0,
      paymentMethod: 'Bank transfer',
      leadTimeDays: 7,
      notes: ''
    };
  }
}
