import {
  Component,
  ElementRef,
  OnDestroy,
  ViewChild
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  LucideBoxes,
  LucideCalendarClock,
  LucideCheck,
  LucidePackage,
  LucidePill,
  LucidePlus,
  LucideScanBarcode,
  LucideShoppingCart
} from '@lucide/angular';
import { ButtonComponent } from '../../shared/components/button/button';
import { DrawerComponent } from '../../shared/components/drawer/drawer';
import { BadgeComponent } from '../../shared/components/badge/badge';
import {
  DOSAGE_FORMS,
  InventoryStore,
  Medicine,
  MedicineDraft,
  SUPPLIERS,
  THERAPEUTIC_CLASSES,
  daysUntil,
  expiryHint,
  formatDate,
  formatMoney,
  formatPrice
} from '../../core/inventory';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    ButtonComponent,
    BadgeComponent,
    DrawerComponent,
    LucidePill,
    LucideBoxes,
    LucideCalendarClock,
    LucideShoppingCart,
    LucideScanBarcode,
    LucidePlus,
    LucideCheck,
    LucidePackage
  ],
  templateUrl: './inventory.html',
  styleUrl: './inventory.scss'
})
export class InventoryComponent implements OnDestroy {
  @ViewChild('scanInput') scanInput?: ElementRef<HTMLInputElement>;

  readonly store: InventoryStore;
  readonly forms = DOSAGE_FORMS;
  readonly classes = THERAPEUTIC_CLASSES;
  readonly suppliers = SUPPLIERS;

  readonly formatMoney = formatMoney;
  readonly formatPrice = formatPrice;
  readonly formatDate = formatDate;
  readonly expiryHint = expiryHint;
  readonly daysUntil = daysUntil;

  addOpen = false;
  addSubmitted = false;
  scanOpen = false;
  scanValue = '';
  toast = '';

  draft: MedicineDraft = this.emptyDraft();

  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor(store: InventoryStore) {
    this.store = store;
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  openAdd(): void {
    this.draft = this.emptyDraft();
    this.addSubmitted = false;
    this.addOpen = true;
  }

  closeAdd(): void {
    this.addOpen = false;
  }

  openScan(): void {
    this.scanValue = '';
    this.scanOpen = true;
    setTimeout(() => this.scanInput?.nativeElement.focus(), 60);
  }

  closeScan(): void {
    this.scanOpen = false;
  }

  get draftValid(): boolean {
    const draft = this.draft;
    return (
      !!draft.generic.trim() &&
      !!draft.brand.trim() &&
      !!draft.strength.trim() &&
      draft.onHand >= 0 &&
      draft.reorderMin >= 0 &&
      draft.reorderMax > draft.reorderMin &&
      draft.unitPrice >= 0
    );
  }

  saveMedicine(): void {
    if (!this.draftValid) {
      this.addSubmitted = true;
      return;
    }

    const medicine = this.store.addMedicine({
      ...this.draft,
      generic: this.draft.generic.trim(),
      brand: this.draft.brand.trim(),
      strength: this.draft.strength.trim(),
      barcode: this.draft.barcode.trim(),
      sku: this.draft.sku.trim(),
      shelf: this.draft.shelf.trim(),
      storage: this.draft.storage.trim()
    });

    this.addOpen = false;
    this.addSubmitted = false;
    this.draft = this.emptyDraft();
    this.showToast(`${medicine.brand} (${medicine.generic}) added to the drug master.`);
  }

  generateCodes(): void {
    const brand = (this.draft.brand || this.draft.generic || 'MED')
      .replace(/[^a-z0-9]/gi, '')
      .slice(0, 3)
      .toUpperCase()
      .padEnd(3, 'X');
    const suffix = `${this.store.medicines().length + 1}`.padStart(3, '0');

    this.draft.sku = `${brand}-${suffix}`;
    this.draft.barcode = `89${Math.floor(1_000_000_000 + Math.random() * 8_999_999_999)}`;
  }

  get scanResult(): Medicine | undefined {
    const code = this.scanValue.trim().toLowerCase();
    if (!code) return undefined;

    return this.store
      .medicines()
      .find(
        (medicine) =>
          medicine.barcode.toLowerCase() === code || medicine.sku.toLowerCase() === code
      );
  }

  scanNearestExpiry(medicineId: string): string {
    const batch = this.store.nextExpiryFor(medicineId);
    return batch ? `${formatDate(batch.expiry)} · ${expiryHint(batch.expiry)}` : 'No active batch';
  }

  formatUnits(value: number): string {
    return new Intl.NumberFormat('en-US').format(value);
  }

  showToast(message: string): void {
    this.toast = message;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = ''), 4200);
  }

  private emptyDraft(): MedicineDraft {
    return {
      generic: '',
      brand: '',
      form: 'Tablet',
      strength: '',
      category: 'Antibiotic',
      schedule: 'Rx',
      barcode: '',
      sku: '',
      onHand: 0,
      reorderMin: 100,
      reorderMax: 400,
      unitPrice: 0,
      supplier: 'EPSA',
      leadTimeDays: 7,
      shelf: '',
      storage: '15–30 °C'
    };
  }
}
