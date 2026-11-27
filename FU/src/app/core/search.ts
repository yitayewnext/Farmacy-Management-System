import { Injectable, inject } from '@angular/core';
import { SECTION_PERMISSIONS, SectionKey } from './access';
import { AuthStore } from './auth';
import { BillingStore, Claim, CustomerAccount, Invoice } from './billing';
import { BranchesStore, Requisition, StockTransfer } from './branches';
import { DispensingStore, Patient, Prescription } from './dispensing';
import { formatDate, formatMoney, InventoryStore, Medicine, stockState } from './inventory';
import { ProcurementStore, PurchaseOrder, Supplier } from './procurement';

export type SearchGroupKey =
  | 'patients'
  | 'prescriptions'
  | 'medicines'
  | 'suppliers'
  | 'orders'
  | 'invoices'
  | 'claims'
  | 'accounts'
  | 'transfers'
  | 'requisitions';

export type SearchTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'primary';

export interface SearchResult {
  id: string;
  group: SearchGroupKey;
  title: string;
  subtitle: string;
  meta: string;
  tone: SearchTone;
  url: string;
  queryParams: Record<string, string>;
}

export interface SearchGroup {
  key: SearchGroupKey;
  label: string;
  results: SearchResult[];
}

interface Candidate {
  keys: string[];
  result: SearchResult;
}

const MAX_PER_GROUP = 4;
const MIN_QUERY_LENGTH = 2;

@Injectable({ providedIn: 'root' })
export class GlobalSearchService {
  private readonly auth = inject(AuthStore);
  private readonly inventory = inject(InventoryStore);
  private readonly dispensing = inject(DispensingStore);
  private readonly procurement = inject(ProcurementStore);
  private readonly billing = inject(BillingStore);
  private readonly branches = inject(BranchesStore);

  search(raw: string): SearchGroup[] {
    const query = raw.trim().toLowerCase();
    if (query.length < MIN_QUERY_LENGTH) return [];

    const tokens = query.split(/\s+/).filter(Boolean);
    const groups: SearchGroup[] = [];

    const add = (
      key: SearchGroupKey,
      label: string,
      section: SectionKey,
      candidates: Candidate[]
    ): void => {
      if (!this.can(section)) return;
      const results = rank(candidates, tokens);
      if (results.length > 0) groups.push({ key, label, results });
    };

    add('patients', 'Patients', 'dispensing', this.dispensing.patients().map((patient) => this.patient(patient)));
    add(
      'prescriptions',
      'Prescriptions',
      'dispensing',
      this.dispensing.prescriptions().map((rx) => this.prescription(rx))
    );
    add('medicines', 'Medicines', 'inventory', this.inventory.medicines().map((medicine) => this.medicine(medicine)));
    add('suppliers', 'Suppliers', 'procurement', this.procurement.suppliers().map((supplier) => this.supplier(supplier)));
    add('orders', 'Purchase orders', 'procurement', this.procurement.orders().map((order) => this.order(order)));
    add('invoices', 'Invoices', 'billing', this.billing.invoices().map((invoice) => this.invoice(invoice)));
    add('claims', 'Insurance claims', 'billing', this.billing.claims().map((claim) => this.claim(claim)));
    add('accounts', 'Accounts', 'billing', this.billing.accounts().map((account) => this.account(account)));
    add('transfers', 'Stock transfers', 'branches', this.branches.transfers().map((transfer) => this.transfer(transfer)));
    add(
      'requisitions',
      'Requisitions',
      'branches',
      this.branches.requisitions().map((requisition) => this.requisition(requisition))
    );

    return groups;
  }

  private can(section: SectionKey): boolean {
    return this.auth.canAny(SECTION_PERMISSIONS[section]);
  }

  private patient(patient: Patient): Candidate {
    return {
      keys: [
        patient.name,
        patient.code,
        patient.phone,
        patient.allergies.join(' '),
        patient.conditions.join(' ')
      ],
      result: {
        id: patient.id,
        group: 'patients',
        title: patient.name,
        subtitle: `${patient.sex}, ${patient.age} yrs · ${patient.phone}`,
        meta: patient.code,
        tone: 'neutral',
        url: '/dispensing/patients',
        queryParams: { patient: patient.id }
      }
    };
  }

  private prescription(rx: Prescription): Candidate {
    const patient = this.dispensing.patientById(rx.patientId);
    const doctor = this.dispensing.doctorById(rx.doctorId);
    const status = this.dispensing.statusLabel(rx.status);
    return {
      keys: [rx.number, patient?.name ?? '', patient?.code ?? '', doctor?.name ?? '', status, rx.note],
      result: {
        id: rx.id,
        group: 'prescriptions',
        title: rx.number,
        subtitle: `${patient?.name ?? 'Unknown patient'} · ${formatDate(rx.issuedAt)}`,
        meta: status,
        tone: prescriptionTone(rx.status),
        url: '/dispensing/prescriptions',
        queryParams: { rx: rx.id }
      }
    };
  }

  private medicine(medicine: Medicine): Candidate {
    const stock = stockState(medicine);
    return {
      keys: [
        medicine.brand,
        medicine.generic,
        medicine.strength,
        medicine.sku,
        medicine.barcode,
        medicine.category,
        medicine.form,
        medicine.supplier
      ],
      result: {
        id: medicine.id,
        group: 'medicines',
        title: `${medicine.brand} ${medicine.strength}`,
        subtitle: `${medicine.generic} · ${medicine.form} · ${medicine.supplier}`,
        meta: `${medicine.onHand} on hand`,
        tone: stock === 'out' ? 'danger' : stock === 'low' ? 'warning' : 'success',
        url: '/inventory/catalog',
        queryParams: { medicine: medicine.id }
      }
    };
  }

  private supplier(supplier: Supplier): Candidate {
    return {
      keys: [
        supplier.name,
        supplier.contactPerson,
        supplier.phone,
        supplier.email,
        supplier.tin,
        supplier.address,
        supplier.catalog.join(' ')
      ],
      result: {
        id: supplier.id,
        group: 'suppliers',
        title: supplier.name,
        subtitle: `${supplier.contactPerson} · ${supplier.phone}`,
        meta: supplier.status === 'active' ? 'Active' : 'On hold',
        tone: supplier.status === 'active' ? 'success' : 'warning',
        url: '/procurement/suppliers',
        queryParams: { supplier: supplier.id }
      }
    };
  }

  private order(order: PurchaseOrder): Candidate {
    const supplier = this.procurement.supplierById(order.supplierId);
    const label = orderLabel(order);
    return {
      keys: [order.number, supplier?.name ?? '', label, order.createdBy, order.note],
      result: {
        id: order.id,
        group: 'orders',
        title: order.number,
        subtitle: `${supplier?.name ?? 'Unknown supplier'} · ${order.lines.length} line${
          order.lines.length === 1 ? '' : 's'
        }`,
        meta: label,
        tone: orderTone(order, this.procurement),
        url: '/procurement/purchase-orders',
        queryParams: { po: order.id }
      }
    };
  }

  private invoice(invoice: Invoice): Candidate {
    const account = this.billing.accountById(invoice.customerId);
    const payer = this.billing.payerById(invoice.payerId);
    const status = this.billing.invoiceStatus(invoice);
    return {
      keys: [
        invoice.number,
        invoice.customerName,
        account?.code ?? '',
        payer?.name ?? '',
        status,
        invoice.note
      ],
      result: {
        id: invoice.id,
        group: 'invoices',
        title: invoice.number,
        subtitle: `${invoice.customerName} · ${formatDate(invoice.issuedAt)}`,
        meta: status,
        tone: this.billing.invoiceTone(status),
        url: '/billing/invoices',
        queryParams: { invoice: invoice.id }
      }
    };
  }

  private claim(claim: Claim): Candidate {
    const invoice = this.billing.invoiceById(claim.invoiceId);
    const payer = this.billing.payerById(claim.payerId);
    const policy = this.billing.policyById(claim.policyId);
    return {
      keys: [
        claim.number,
        this.billing.claimCustomerName(claim),
        payer?.name ?? '',
        invoice?.number ?? '',
        policy?.number ?? '',
        policy?.plan ?? '',
        claim.status,
        claim.note
      ],
      result: {
        id: claim.id,
        group: 'claims',
        title: claim.number,
        subtitle: `${this.billing.claimCustomerName(claim)} · ${invoice?.number ?? 'No invoice linked'}`,
        meta: claim.status,
        tone: this.billing.claimTone(claim.status),
        url: '/billing/claims',
        queryParams: { claim: claim.id }
      }
    };
  }

  private account(account: CustomerAccount): Candidate {
    const state = this.billing.creditState(account);
    return {
      keys: [account.name, account.code, account.phone, account.contact, account.type],
      result: {
        id: account.id,
        group: 'accounts',
        title: account.name,
        subtitle: `${account.code} · ${account.type} · ${account.phone}`,
        meta: formatMoney(account.balance),
        tone: state === 'over' ? 'danger' : state === 'near' ? 'warning' : 'neutral',
        url: '/billing/accounts',
        queryParams: { account: account.id }
      }
    };
  }

  private transfer(transfer: StockTransfer): Candidate {
    const from = this.branches.branchName(transfer.fromId);
    const to = this.branches.branchName(transfer.toId);
    const medicines = transfer.lines
      .map((line) => this.branches.medicineById(line.medicineId)?.brand ?? '')
      .join(' ');
    return {
      keys: [transfer.id, from, to, transfer.carrier, transfer.status, transfer.note, medicines],
      result: {
        id: transfer.id,
        group: 'transfers',
        title: transfer.id,
        subtitle: `${from} → ${to} · ${transfer.lines.length} line${
          transfer.lines.length === 1 ? '' : 's'
        }`,
        meta: transfer.status,
        tone: transferTone(transfer.status),
        url: '/branches/transfers',
        queryParams: { transfer: transfer.id }
      }
    };
  }

  private requisition(requisition: Requisition): Candidate {
    const branch = this.branches.branchName(requisition.branchId);
    const medicines = requisition.lines
      .map((line) => this.branches.medicineById(line.medicineId)?.brand ?? '')
      .join(' ');
    return {
      keys: [
        requisition.id,
        branch,
        requisition.requestedBy,
        requisition.status,
        requisition.urgency,
        requisition.note,
        medicines
      ],
      result: {
        id: requisition.id,
        group: 'requisitions',
        title: requisition.id,
        subtitle: `${branch} · ${requisition.requestedBy}`,
        meta: requisition.urgency === 'Urgent' ? `Urgent · ${requisition.status}` : requisition.status,
        tone: requisitionTone(requisition.status),
        url: '/branches/requisitions',
        queryParams: { requisition: requisition.id }
      }
    };
  }
}

function rank(candidates: Candidate[], tokens: string[]): SearchResult[] {
  const scored: { score: number; index: number; result: SearchResult }[] = [];

  candidates.forEach((candidate, index) => {
    const score = scoreKeys(candidate.keys, tokens);
    if (score > 0) scored.push({ score, index, result: candidate.result });
  });

  scored.sort(
    (a, b) => b.score - a.score || a.index - b.index || a.result.title.localeCompare(b.result.title)
  );

  return scored.slice(0, MAX_PER_GROUP).map((entry) => entry.result);
}

function scoreKeys(keys: string[], tokens: string[]): number {
  let total = 0;

  for (const token of tokens) {
    let best = 0;

    for (const key of keys) {
      const field = key.toLowerCase();
      if (!field) continue;
      if (field === token) {
        best = 120;
        continue;
      }
      if (field.startsWith(token)) {
        best = Math.max(best, 60);
        continue;
      }
      const index = field.indexOf(token);
      if (index < 0) continue;
      const boundary = index === 0 || /[\s\-/.,·]/.test(field[index - 1]);
      best = Math.max(best, boundary ? 45 : 20);
    }

    if (best === 0) return 0;
    total += best;
  }

  return total;
}

function prescriptionTone(status: Prescription['status']): SearchTone {
  if (status === 'dispensed') return 'success';
  if (status === 'partial') return 'info';
  if (status === 'pending') return 'warning';
  return 'neutral';
}

function orderLabel(order: PurchaseOrder): string {
  if (order.status === 'sent') return 'Awaiting delivery';
  if (order.status === 'partial') return 'Partially received';
  if (order.status === 'received') return 'Received';
  if (order.status === 'cancelled') return 'Cancelled';
  return 'Draft';
}

function orderTone(order: PurchaseOrder, store: ProcurementStore): SearchTone {
  if (order.status === 'received') return 'success';
  if (order.status === 'partial') return 'warning';
  if (order.status === 'sent') return store.isOverdue(order) ? 'danger' : 'info';
  return 'neutral';
}

function transferTone(status: StockTransfer['status']): SearchTone {
  if (status === 'Requested') return 'warning';
  if (status === 'Approved') return 'info';
  if (status === 'In transit') return 'primary';
  if (status === 'Received') return 'success';
  return 'neutral';
}

function requisitionTone(status: Requisition['status']): SearchTone {
  if (status === 'Approved') return 'info';
  if (status === 'Fulfilled') return 'success';
  if (status === 'Rejected') return 'neutral';
  return 'warning';
}
