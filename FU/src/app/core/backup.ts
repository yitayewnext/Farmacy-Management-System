import { Injectable, inject } from '@angular/core';
import { BillingStore } from './billing';
import { BranchesStore } from './branches';
import { DayCloseStore } from './day-close';
import { DispensingStore } from './dispensing';
import { InventoryStore } from './inventory';
import { ProcurementStore } from './procurement';
import { SettingsStore } from './settings';
import { StaffStore } from './staff';

export interface BackupSection {
  label: string;
  count: number;
  records: unknown[];
}

export interface BackupResult {
  filename: string;
  totalRecords: number;
}

@Injectable({ providedIn: 'root' })
export class BackupService {
  private readonly inventory = inject(InventoryStore);
  private readonly branches = inject(BranchesStore);
  private readonly procurement = inject(ProcurementStore);
  private readonly billing = inject(BillingStore);
  private readonly dispensing = inject(DispensingStore);
  private readonly staff = inject(StaffStore);
  private readonly dayClose = inject(DayCloseStore);
  private readonly settings = inject(SettingsStore);

  sections(): BackupSection[] {
    return [
      { label: 'Medicines', records: this.inventory.medicines() },
      { label: 'Batches', records: this.inventory.batches() },
      { label: 'Stock adjustments', records: this.inventory.adjustments() },
      { label: 'Branches', records: this.branches.branches() },
      { label: 'Stock transfers', records: this.branches.transfers() },
      { label: 'Requisitions', records: this.branches.requisitions() },
      { label: 'Suppliers', records: this.procurement.suppliers() },
      { label: 'Purchase orders', records: this.procurement.orders() },
      { label: 'Goods receipts', records: this.procurement.receipts() },
      { label: 'Purchase returns', records: this.procurement.returns() },
      { label: 'Payers', records: this.billing.payers() },
      { label: 'Policies', records: this.billing.policies() },
      { label: 'Claims', records: this.billing.claims() },
      { label: 'Invoices', records: this.billing.invoices() },
      { label: 'Payments', records: this.billing.payments() },
      { label: 'Customer accounts', records: this.billing.accounts() },
      { label: 'Chronic medications', records: this.billing.chronicMeds() },
      { label: 'Expenses', records: this.dayClose.expenses() },
      { label: 'Supplier payments', records: this.dayClose.supplierPayments() },
      { label: 'Day closes', records: this.dayClose.closes() },
      { label: 'Doctors', records: this.dispensing.doctors() },
      { label: 'Patients', records: this.dispensing.patients() },
      { label: 'Prescriptions', records: this.dispensing.prescriptions() },
      { label: 'Dispense records', records: this.dispensing.dispenses() },
      { label: 'Controlled register', records: this.dispensing.controlledEntries() },
      { label: 'Dispense returns', records: this.dispensing.returns() },
      { label: 'Staff', records: this.staff.staff() },
      { label: 'Roles', records: this.staff.roles() },
      { label: 'Cash shifts', records: this.staff.shifts() },
    ].map((section) => ({ ...section, count: section.records.length }));
  }

  totalRecords(): number {
    return this.sections().reduce((total, section) => total + section.count, 0);
  }

  summary(): { label: string; count: number }[] {
    return [
      {
        label: 'Inventory',
        count:
          this.inventory.medicines().length +
          this.inventory.batches().length +
          this.inventory.adjustments().length,
      },
      {
        label: 'Branches',
        count:
          this.branches.branches().length +
          this.branches.transfers().length +
          this.branches.requisitions().length,
      },
      {
        label: 'Procurement',
        count:
          this.procurement.suppliers().length +
          this.procurement.orders().length +
          this.procurement.receipts().length +
          this.procurement.returns().length,
      },
      {
        label: 'Billing',
        count:
          this.billing.payers().length +
          this.billing.policies().length +
          this.billing.claims().length +
          this.billing.invoices().length +
          this.billing.payments().length +
          this.billing.accounts().length +
          this.billing.chronicMeds().length,
      },
      {
        label: 'Finance',
        count:
          this.dayClose.expenses().length +
          this.dayClose.supplierPayments().length +
          this.dayClose.closes().length,
      },
      {
        label: 'Dispensing',
        count:
          this.dispensing.doctors().length +
          this.dispensing.patients().length +
          this.dispensing.prescriptions().length +
          this.dispensing.dispenses().length +
          this.dispensing.controlledEntries().length +
          this.dispensing.returns().length,
      },
      {
        label: 'Staff',
        count: this.staff.staff().length + this.staff.roles().length + this.staff.shifts().length,
      },
    ];
  }

  download(): BackupResult {
    const exportedAt = new Date();
    const filename = `addis-pharma-backup-${exportedAt.toISOString().slice(0, 10)}.json`;
    const snapshot = {
      app: 'FFS Admin',
      version: 1,
      exportedAt: exportedAt.toISOString(),
      pharmacy: this.settings.pharmacy(),
      finance: this.settings.finance(),
      sections: this.sections(),
    };

    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
    this.settings.recordBackup(exportedAt.toISOString());

    return { filename, totalRecords: this.totalRecords() };
  }
}
