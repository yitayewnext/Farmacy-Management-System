import { Injectable, computed, inject, signal } from '@angular/core';
import { AuditStore } from './audit';

export type DosageForm =
  | 'Tablet'
  | 'Capsule'
  | 'Syrup'
  | 'Injection'
  | 'Ointment'
  | 'Drops'
  | 'Inhaler'
  | 'Sachet';

export type DrugSchedule = 'Rx' | 'OTC';

export type StockState = 'in-stock' | 'low' | 'out';

export type ExpiryState = 'healthy' | 'near' | 'critical' | 'expired' | 'quarantined';

export type AdjustmentReason = 'Breakage' | 'Damaged' | 'Spilled' | 'Expired' | 'Count correction';

export interface Medicine {
  id: string;
  generic: string;
  brand: string;
  form: DosageForm;
  strength: string;
  category: string;
  schedule: DrugSchedule;
  sku: string;
  barcode: string;
  onHand: number;
  reorderMin: number;
  reorderMax: number;
  unitPrice: number;
  costPrice: number;
  supplier: string;
  leadTimeDays: number;
  shelf: string;
  storage: string;
}

export interface Batch {
  id: string;
  medicineId: string;
  batchNo: string;
  expiry: string;
  qty: number;
  location: string;
  received: string;
  quarantined: boolean;
}

export interface StockAdjustment {
  id: string;
  medicineId: string;
  batchNo: string;
  reason: AdjustmentReason;
  qty: number;
  note: string;
  loggedAt: string;
  user: string;
}

export interface MedicineDraft {
  generic: string;
  brand: string;
  form: DosageForm;
  strength: string;
  category: string;
  schedule: DrugSchedule;
  barcode: string;
  sku: string;
  onHand: number;
  reorderMin: number;
  reorderMax: number;
  unitPrice: number;
  costPrice?: number;
  supplier: string;
  leadTimeDays: number;
  shelf: string;
  storage: string;
}

export interface AdjustmentDraft {
  medicineId: string;
  batchId: string;
  reason: AdjustmentReason;
  qty: number;
  note: string;
}

export interface BatchDraft {
  medicineId: string;
  batchNo: string;
  expiry: string;
  qty: number;
  location: string;
}

export interface ReorderSuggestion {
  medicine: Medicine;
  suggestedQty: number;
  estimatedCost: number;
  state: StockState;
}

export const DOSAGE_FORMS: DosageForm[] = [
  'Tablet',
  'Capsule',
  'Syrup',
  'Injection',
  'Ointment',
  'Drops',
  'Inhaler',
  'Sachet'
];

export const THERAPEUTIC_CLASSES = [
  'Antibiotic',
  'Analgesic',
  'Antidiabetic',
  'Antihypertensive',
  'Antimalarial',
  'Antihistamine',
  'Gastrointestinal',
  'Respiratory',
  'Vitamin',
  'Electrolyte'
];

export const ADJUSTMENT_REASONS: AdjustmentReason[] = [
  'Breakage',
  'Damaged',
  'Spilled',
  'Expired',
  'Count correction'
];

export const SUPPLIERS = [
  'EPSA',
  'Surgipharm',
  'AMCE',
  'Kilimanjaro Pharma',
  'Cadila Pharma'
];

const MS_DAY = 86_400_000;

function startOfToday(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

export function isoDaysFromNow(days: number): string {
  const date = new Date(startOfToday() + days * MS_DAY);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function daysUntil(iso: string): number {
  const parts = iso.split('-').map(Number);
  const target = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  return Math.round((target - startOfToday()) / MS_DAY);
}

export function expiryState(batch: Batch): ExpiryState {
  const days = daysUntil(batch.expiry);
  if (days < 0) return 'expired';
  if (batch.quarantined) return 'quarantined';
  if (days <= 30) return 'critical';
  if (days <= 90) return 'near';
  return 'healthy';
}

export function stockState(medicine: Medicine): StockState {
  if (medicine.onHand <= 0) return 'out';
  if (medicine.onHand <= medicine.reorderMin) return 'low';
  return 'in-stock';
}

export function formatMoney(value: number): string {
  return `Br ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value)}`;
}

export function formatPrice(value: number): string {
  return `Br ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)}`;
}

export function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date);
}

export function formatStamp(iso: string): string {
  return formatDate(iso.slice(0, 10));
}

export function expiryHint(iso: string): string {
  const days = daysUntil(iso);
  if (days < 0) return `${Math.abs(days)} days overdue`;
  if (days === 0) return 'Expires today';
  return `in ${days} days`;
}

export function loggedAt(daysAgo: number): string {
  const date = new Date(startOfToday() - daysAgo * MS_DAY + 10 * 60 * 60 * 1000);
  return date.toISOString();
}

const MEDICINES: Medicine[] = [
  {
    id: 'med-01',
    generic: 'Amoxicillin',
    brand: 'Amoxil',
    form: 'Capsule',
    strength: '500 mg',
    category: 'Antibiotic',
    schedule: 'Rx',
    sku: 'AMX-500-CAP',
    barcode: '8901234500017',
    onHand: 420,
    reorderMin: 200,
    reorderMax: 900,
    unitPrice: 4.2,
    costPrice: 3.15,
    supplier: 'EPSA',
    leadTimeDays: 5,
    shelf: 'A-01 · Rack 2',
    storage: '15–25 °C, dry'
  },
  {
    id: 'med-02',
    generic: 'Azithromycin',
    brand: 'Zithromax',
    form: 'Tablet',
    strength: '250 mg',
    category: 'Antibiotic',
    schedule: 'Rx',
    sku: 'AZI-250-TAB',
    barcode: '8901234500024',
    onHand: 96,
    reorderMin: 120,
    reorderMax: 400,
    unitPrice: 12.5,
    costPrice: 9.4,
    supplier: 'Surgipharm',
    leadTimeDays: 7,
    shelf: 'A-02 · Rack 1',
    storage: 'Below 25 °C'
  },
  {
    id: 'med-03',
    generic: 'Paracetamol',
    brand: 'Panadol',
    form: 'Tablet',
    strength: '500 mg',
    category: 'Analgesic',
    schedule: 'OTC',
    sku: 'PCM-500-TAB',
    barcode: '8901234500031',
    onHand: 1840,
    reorderMin: 600,
    reorderMax: 2400,
    unitPrice: 1.1,
    costPrice: 0.68,
    supplier: 'EPSA',
    leadTimeDays: 4,
    shelf: 'B-01 · Rack 1',
    storage: '15–30 °C'
  },
  {
    id: 'med-04',
    generic: 'Ibuprofen',
    brand: 'Brufen',
    form: 'Tablet',
    strength: '400 mg',
    category: 'Analgesic',
    schedule: 'OTC',
    sku: 'IBU-400-TAB',
    barcode: '8901234500048',
    onHand: 128,
    reorderMin: 300,
    reorderMax: 1200,
    unitPrice: 1.8,
    costPrice: 1.25,
    supplier: 'Surgipharm',
    leadTimeDays: 6,
    shelf: 'B-02 · Rack 2',
    storage: '15–30 °C'
  },
  {
    id: 'med-05',
    generic: 'Metformin',
    brand: 'Glucophage',
    form: 'Tablet',
    strength: '850 mg',
    category: 'Antidiabetic',
    schedule: 'Rx',
    sku: 'MET-850-TAB',
    barcode: '8901234500055',
    onHand: 640,
    reorderMin: 300,
    reorderMax: 1200,
    unitPrice: 2.4,
    costPrice: 1.72,
    supplier: 'AMCE',
    leadTimeDays: 9,
    shelf: 'C-01 · Rack 1',
    storage: '15–30 °C'
  },
  {
    id: 'med-06',
    generic: 'Amlodipine',
    brand: 'Norvasc',
    form: 'Tablet',
    strength: '5 mg',
    category: 'Antihypertensive',
    schedule: 'Rx',
    sku: 'AML-005-TAB',
    barcode: '8901234500062',
    onHand: 0,
    reorderMin: 150,
    reorderMax: 600,
    unitPrice: 3.1,
    costPrice: 2.28,
    supplier: 'Kilimanjaro Pharma',
    leadTimeDays: 8,
    shelf: 'C-02 · Rack 1',
    storage: '15–25 °C'
  },
  {
    id: 'med-07',
    generic: 'Artemether / Lumefantrine',
    brand: 'Coartem',
    form: 'Tablet',
    strength: '20 / 120 mg',
    category: 'Antimalarial',
    schedule: 'Rx',
    sku: 'COA-201-TAB',
    barcode: '8901234500079',
    onHand: 210,
    reorderMin: 100,
    reorderMax: 400,
    unitPrice: 18.75,
    costPrice: 15.2,
    supplier: 'EPSA',
    leadTimeDays: 5,
    shelf: 'C-03 · Rack 2',
    storage: 'Below 30 °C'
  },
  {
    id: 'med-08',
    generic: 'Cetirizine',
    brand: 'Zyrtec',
    form: 'Tablet',
    strength: '10 mg',
    category: 'Antihistamine',
    schedule: 'OTC',
    sku: 'CET-010-TAB',
    barcode: '8901234500086',
    onHand: 520,
    reorderMin: 200,
    reorderMax: 800,
    unitPrice: 2.2,
    costPrice: 1.45,
    supplier: 'Cadila Pharma',
    leadTimeDays: 10,
    shelf: 'D-02 · Rack 1',
    storage: '15–30 °C'
  },
  {
    id: 'med-09',
    generic: 'Omeprazole',
    brand: 'Losec',
    form: 'Capsule',
    strength: '20 mg',
    category: 'Gastrointestinal',
    schedule: 'Rx',
    sku: 'OMP-020-CAP',
    barcode: '8901234500093',
    onHand: 75,
    reorderMin: 150,
    reorderMax: 500,
    unitPrice: 6.4,
    costPrice: 4.85,
    supplier: 'Surgipharm',
    leadTimeDays: 7,
    shelf: 'D-01 · Rack 2',
    storage: 'Below 25 °C, dry'
  },
  {
    id: 'med-10',
    generic: 'Salbutamol',
    brand: 'Ventolin',
    form: 'Inhaler',
    strength: '100 mcg',
    category: 'Respiratory',
    schedule: 'Rx',
    sku: 'SAL-100-INH',
    barcode: '8901234500109',
    onHand: 58,
    reorderMin: 40,
    reorderMax: 150,
    unitPrice: 145,
    costPrice: 118,
    supplier: 'Kilimanjaro Pharma',
    leadTimeDays: 12,
    shelf: 'E-02 · Rack 1',
    storage: '15–25 °C, away from heat'
  },
  {
    id: 'med-11',
    generic: 'Vitamin C',
    brand: 'Redoxon',
    form: 'Tablet',
    strength: '500 mg',
    category: 'Vitamin',
    schedule: 'OTC',
    sku: 'VIT-500-TAB',
    barcode: '8901234500116',
    onHand: 900,
    reorderMin: 250,
    reorderMax: 1000,
    unitPrice: 1.35,
    costPrice: 0.82,
    supplier: 'Cadila Pharma',
    leadTimeDays: 10,
    shelf: 'F-01 · Rack 1',
    storage: 'Below 25 °C, dry'
  },
  {
    id: 'med-12',
    generic: 'Ceftriaxone',
    brand: 'Rocephin',
    form: 'Injection',
    strength: '1 g',
    category: 'Antibiotic',
    schedule: 'Rx',
    sku: 'CEF-001-INJ',
    barcode: '8901234500123',
    onHand: 34,
    reorderMin: 60,
    reorderMax: 240,
    unitPrice: 28.5,
    costPrice: 23.4,
    supplier: 'AMCE',
    leadTimeDays: 9,
    shelf: 'E-01 · Cold chain',
    storage: '2–8 °C, protect from light'
  },
  {
    id: 'med-13',
    generic: 'Diclofenac',
    brand: 'Voltaren',
    form: 'Tablet',
    strength: '50 mg',
    category: 'Analgesic',
    schedule: 'Rx',
    sku: 'DIC-050-TAB',
    barcode: '8901234500130',
    onHand: 380,
    reorderMin: 150,
    reorderMax: 600,
    unitPrice: 2.05,
    costPrice: 1.32,
    supplier: 'Surgipharm',
    leadTimeDays: 6,
    shelf: 'B-03 · Rack 1',
    storage: '15–30 °C'
  },
  {
    id: 'med-14',
    generic: 'Oral rehydration salts',
    brand: 'ORS Sachet',
    form: 'Sachet',
    strength: '20.5 g',
    category: 'Electrolyte',
    schedule: 'OTC',
    sku: 'ORS-205-SAC',
    barcode: '8901234500147',
    onHand: 1200,
    reorderMin: 400,
    reorderMax: 1600,
    unitPrice: 0.85,
    costPrice: 0.52,
    supplier: 'EPSA',
    leadTimeDays: 4,
    shelf: 'F-02 · Rack 2',
    storage: '15–30 °C, dry'
  },
  {
    id: 'med-15',
    generic: 'Morphine sulfate',
    brand: 'Morphine',
    form: 'Injection',
    strength: '10 mg/mL',
    category: 'Analgesic',
    schedule: 'Rx',
    sku: 'MOR-010-INJ',
    barcode: '8901234500154',
    onHand: 40,
    reorderMin: 12,
    reorderMax: 60,
    unitPrice: 38.5,
    costPrice: 32,
    supplier: 'AMCE',
    leadTimeDays: 9,
    shelf: 'N-01 · Locked safe',
    storage: 'Narcotic cabinet, 15–25 °C'
  },
  {
    id: 'med-16',
    generic: 'Tramadol',
    brand: 'Tramal',
    form: 'Capsule',
    strength: '50 mg',
    category: 'Analgesic',
    schedule: 'Rx',
    sku: 'TRA-050-CAP',
    barcode: '8901234500161',
    onHand: 180,
    reorderMin: 60,
    reorderMax: 300,
    unitPrice: 3.4,
    costPrice: 2.35,
    supplier: 'Surgipharm',
    leadTimeDays: 7,
    shelf: 'N-01 · Locked safe',
    storage: 'Locked cabinet, below 25 °C'
  },
  {
    id: 'med-17',
    generic: 'Diazepam',
    brand: 'Valium',
    form: 'Tablet',
    strength: '5 mg',
    category: 'Sedative',
    schedule: 'Rx',
    sku: 'DIA-005-TAB',
    barcode: '8901234500178',
    onHand: 120,
    reorderMin: 40,
    reorderMax: 200,
    unitPrice: 2.1,
    costPrice: 1.5,
    supplier: 'EPSA',
    leadTimeDays: 5,
    shelf: 'N-01 · Locked safe',
    storage: 'Locked cabinet, 15–30 °C'
  }
];

const BATCHES: Batch[] = [
  {
    id: 'bat-01',
    medicineId: 'med-01',
    batchNo: 'AMX-2409',
    expiry: isoDaysFromNow(8),
    qty: 60,
    location: 'A-01 · Rack 2',
    received: isoDaysFromNow(-284),
    quarantined: false
  },
  {
    id: 'bat-02',
    medicineId: 'med-01',
    batchNo: 'AMX-2502',
    expiry: isoDaysFromNow(214),
    qty: 220,
    location: 'A-01 · Rack 2',
    received: isoDaysFromNow(-96),
    quarantined: false
  },
  {
    id: 'bat-03',
    medicineId: 'med-01',
    batchNo: 'AMX-2504',
    expiry: isoDaysFromNow(342),
    qty: 140,
    location: 'A-01 · Rack 2',
    received: isoDaysFromNow(-32),
    quarantined: false
  },
  {
    id: 'bat-04',
    medicineId: 'med-02',
    batchNo: 'AZI-2410',
    expiry: isoDaysFromNow(22),
    qty: 36,
    location: 'A-02 · Rack 1',
    received: isoDaysFromNow(-296),
    quarantined: false
  },
  {
    id: 'bat-05',
    medicineId: 'med-02',
    batchNo: 'AZI-2502',
    expiry: isoDaysFromNow(184),
    qty: 60,
    location: 'A-02 · Rack 1',
    received: isoDaysFromNow(-110),
    quarantined: false
  },
  {
    id: 'bat-06',
    medicineId: 'med-03',
    batchNo: 'PCM-2504',
    expiry: isoDaysFromNow(41),
    qty: 700,
    location: 'B-01 · Rack 1',
    received: isoDaysFromNow(-268),
    quarantined: false
  },
  {
    id: 'bat-07',
    medicineId: 'med-03',
    batchNo: 'PCM-2506',
    expiry: isoDaysFromNow(286),
    qty: 1140,
    location: 'B-01 · Rack 1',
    received: isoDaysFromNow(-102),
    quarantined: false
  },
  {
    id: 'bat-08',
    medicineId: 'med-04',
    batchNo: 'IBU-2408',
    expiry: isoDaysFromNow(67),
    qty: 128,
    location: 'B-02 · Rack 2',
    received: isoDaysFromNow(-238),
    quarantined: false
  },
  {
    id: 'bat-09',
    medicineId: 'med-05',
    batchNo: 'MET-2503',
    expiry: isoDaysFromNow(152),
    qty: 400,
    location: 'C-01 · Rack 1',
    received: isoDaysFromNow(-128),
    quarantined: false
  },
  {
    id: 'bat-10',
    medicineId: 'med-05',
    batchNo: 'MET-2505',
    expiry: isoDaysFromNow(318),
    qty: 240,
    location: 'C-01 · Rack 1',
    received: isoDaysFromNow(-42),
    quarantined: false
  },
  {
    id: 'bat-11',
    medicineId: 'med-07',
    batchNo: 'COA-2502',
    expiry: isoDaysFromNow(88),
    qty: 210,
    location: 'C-03 · Rack 2',
    received: isoDaysFromNow(-172),
    quarantined: false
  },
  {
    id: 'bat-12',
    medicineId: 'med-09',
    batchNo: 'OMP-2411',
    expiry: isoDaysFromNow(18),
    qty: 75,
    location: 'D-01 · Rack 2',
    received: isoDaysFromNow(-312),
    quarantined: false
  },
  {
    id: 'bat-13',
    medicineId: 'med-12',
    batchNo: 'CEF-2409',
    expiry: isoDaysFromNow(-12),
    qty: 20,
    location: 'E-01 · Cold chain',
    received: isoDaysFromNow(-376),
    quarantined: true
  },
  {
    id: 'bat-14',
    medicineId: 'med-12',
    batchNo: 'CEF-2505',
    expiry: isoDaysFromNow(122),
    qty: 14,
    location: 'E-01 · Cold chain',
    received: isoDaysFromNow(-98),
    quarantined: false
  },
  {
    id: 'bat-15',
    medicineId: 'med-10',
    batchNo: 'SAL-2504',
    expiry: isoDaysFromNow(243),
    qty: 58,
    location: 'E-02 · Rack 1',
    received: isoDaysFromNow(-122),
    quarantined: false
  },
  {
    id: 'bat-16',
    medicineId: 'med-11',
    batchNo: 'VIT-2506',
    expiry: isoDaysFromNow(365),
    qty: 900,
    location: 'F-01 · Rack 1',
    received: isoDaysFromNow(-30),
    quarantined: false
  },
  {
    id: 'bat-17',
    medicineId: 'med-13',
    batchNo: 'DIC-2503',
    expiry: isoDaysFromNow(84),
    qty: 380,
    location: 'B-03 · Rack 1',
    received: isoDaysFromNow(-196),
    quarantined: false
  },
  {
    id: 'bat-18',
    medicineId: 'med-14',
    batchNo: 'ORS-2505',
    expiry: isoDaysFromNow(400),
    qty: 1200,
    location: 'F-02 · Rack 2',
    received: isoDaysFromNow(-40),
    quarantined: false
  },
  {
    id: 'bat-19',
    medicineId: 'med-08',
    batchNo: 'CET-2504',
    expiry: isoDaysFromNow(304),
    qty: 520,
    location: 'D-02 · Rack 1',
    received: isoDaysFromNow(-64),
    quarantined: false
  },
  {
    id: 'bat-20',
    medicineId: 'med-15',
    batchNo: 'MOR-2504',
    expiry: isoDaysFromNow(180),
    qty: 24,
    location: 'N-01 · Locked safe',
    received: isoDaysFromNow(-120),
    quarantined: false
  },
  {
    id: 'bat-21',
    medicineId: 'med-15',
    batchNo: 'MOR-2506',
    expiry: isoDaysFromNow(410),
    qty: 16,
    location: 'N-01 · Locked safe',
    received: isoDaysFromNow(-38),
    quarantined: false
  },
  {
    id: 'bat-22',
    medicineId: 'med-16',
    batchNo: 'TRA-2505',
    expiry: isoDaysFromNow(240),
    qty: 120,
    location: 'N-01 · Locked safe',
    received: isoDaysFromNow(-86),
    quarantined: false
  },
  {
    id: 'bat-23',
    medicineId: 'med-16',
    batchNo: 'TRA-2506',
    expiry: isoDaysFromNow(386),
    qty: 60,
    location: 'N-01 · Locked safe',
    received: isoDaysFromNow(-44),
    quarantined: false
  },
  {
    id: 'bat-24',
    medicineId: 'med-17',
    batchNo: 'DIA-2503',
    expiry: isoDaysFromNow(150),
    qty: 120,
    location: 'N-01 · Locked safe',
    received: isoDaysFromNow(-146),
    quarantined: false
  }
];

const ADJUSTMENTS: StockAdjustment[] = [
  {
    id: 'adj-01',
    medicineId: 'med-12',
    batchNo: 'CEF-2409',
    reason: 'Expired',
    qty: 6,
    note: 'Expired stock moved to disposal cage',
    loggedAt: loggedAt(2),
    user: 'Hanna T.'
  },
  {
    id: 'adj-02',
    medicineId: 'med-01',
    batchNo: 'AMX-2409',
    reason: 'Breakage',
    qty: 8,
    note: 'Bottle fell during restocking',
    loggedAt: loggedAt(3),
    user: 'Yitayew A.'
  },
  {
    id: 'adj-03',
    medicineId: 'med-10',
    batchNo: 'SAL-2504',
    reason: 'Damaged',
    qty: 2,
    note: 'Actuator cracked on inspection',
    loggedAt: loggedAt(5),
    user: 'Selam G.'
  },
  {
    id: 'adj-04',
    medicineId: 'med-14',
    batchNo: 'ORS-2505',
    reason: 'Spilled',
    qty: 15,
    note: 'Water damage in storage room',
    loggedAt: loggedAt(8),
    user: 'Hanna T.'
  },
  {
    id: 'adj-05',
    medicineId: 'med-05',
    batchNo: 'MET-2503',
    reason: 'Count correction',
    qty: 4,
    note: 'Cycle count variance resolved',
    loggedAt: loggedAt(10),
    user: 'Yitayew A.'
  },
  {
    id: 'adj-06',
    medicineId: 'med-09',
    batchNo: 'OMP-2410',
    reason: 'Expired',
    qty: 24,
    note: 'Full batch removed at expiry check',
    loggedAt: loggedAt(34),
    user: 'Selam G.'
  },
  {
    id: 'adj-07',
    medicineId: 'med-14',
    batchNo: 'ORS-2411',
    reason: 'Expired',
    qty: 60,
    note: 'Expired sachets sent for disposal',
    loggedAt: loggedAt(61),
    user: 'Hanna T.'
  },
  {
    id: 'adj-08',
    medicineId: 'med-02',
    batchNo: 'AZI-2404',
    reason: 'Expired',
    qty: 18,
    note: 'Short-dated stock withdrawn at supplier notice',
    loggedAt: loggedAt(120),
    user: 'Yitayew A.'
  }
];

@Injectable({ providedIn: 'root' })
export class InventoryStore {
  private nextMedicineId = 18;
  private nextBatchId = 25;
  private nextAdjustmentId = 9;

  private readonly audit = inject(AuditStore);

  readonly medicines = signal<Medicine[]>(MEDICINES);
  readonly batches = signal<Batch[]>(BATCHES);
  readonly adjustments = signal<StockAdjustment[]>(ADJUSTMENTS);

  readonly totalUnits = computed(() =>
    this.medicines().reduce((sum, medicine) => sum + medicine.onHand, 0)
  );

  readonly stockValue = computed(() =>
    this.medicines().reduce(
      (sum, medicine) => sum + medicine.onHand * medicine.unitPrice,
      0
    )
  );

  readonly reorderRows = computed<ReorderSuggestion[]>(() =>
    this.medicines()
      .filter((medicine) => medicine.onHand <= medicine.reorderMin)
      .map((medicine) => ({
        medicine,
        suggestedQty: Math.max(medicine.reorderMax - medicine.onHand, 0),
        estimatedCost: Math.max(medicine.reorderMax - medicine.onHand, 0) * medicine.unitPrice,
        state: stockState(medicine)
      }))
      .sort((a, b) => a.medicine.onHand / a.medicine.reorderMin - b.medicine.onHand / b.medicine.reorderMin)
  );

  readonly outOfStockCount = computed(
    () => this.medicines().filter((medicine) => medicine.onHand <= 0).length
  );

  readonly expiringBatches = computed(() =>
    this.batches().filter((batch) => {
      const days = daysUntil(batch.expiry);
      return days >= 0 && days <= 90;
    })
  );

  readonly criticalBatches = computed(() =>
    this.batches().filter((batch) => {
      const days = daysUntil(batch.expiry);
      return days >= 0 && days <= 30;
    })
  );

  readonly expiredBatches = computed(() =>
    this.batches().filter((batch) => daysUntil(batch.expiry) < 0)
  );

  readonly quarantinedBatches = computed(() =>
    this.batches().filter((batch) => batch.quarantined)
  );

  readonly categoryCount = computed(
    () => new Set(this.medicines().map((medicine) => medicine.category)).size
  );

  medicineById(id: string): Medicine | undefined {
    return this.medicines().find((medicine) => medicine.id === id);
  }

  batchesFor(medicineId: string): Batch[] {
    return this.batches()
      .filter((batch) => batch.medicineId === medicineId)
      .sort((a, b) => a.expiry.localeCompare(b.expiry));
  }

  nextExpiryFor(medicineId: string): Batch | undefined {
    return this.batches()
      .filter((batch) => batch.medicineId === medicineId && daysUntil(batch.expiry) >= 0)
      .reduce<Batch | undefined>((nearest, batch) => {
        if (!nearest) return batch;
        return batch.expiry < nearest.expiry ? batch : nearest;
      }, undefined);
  }

  setQuarantined(batchId: string, quarantined: boolean): void {
    this.batches.update((batches) =>
      batches.map((batch) => (batch.id === batchId ? { ...batch, quarantined } : batch))
    );
  }

  addBatch(draft: BatchDraft): Batch | undefined {
    if (!this.medicineById(draft.medicineId) || draft.qty <= 0) return undefined;

    const batch: Batch = {
      id: `bat-${this.nextBatchId++}`,
      medicineId: draft.medicineId,
      batchNo: draft.batchNo.trim() || `B-${this.nextBatchId}`,
      expiry: draft.expiry,
      qty: draft.qty,
      location: draft.location.trim() || 'Unassigned',
      received: isoDaysFromNow(0),
      quarantined: false
    };

    this.batches.update((batches) => [...batches, batch]);
    this.medicines.update((medicines) =>
      medicines.map((medicine) =>
        medicine.id === draft.medicineId
          ? { ...medicine, onHand: medicine.onHand + draft.qty }
          : medicine
      )
    );

    return batch;
  }

  deductBatch(batchId: string, qty: number): boolean {
    const batch = this.batches().find((item) => item.id === batchId);
    if (!batch || qty <= 0) return false;

    const deduction = Math.min(qty, batch.qty);
    if (deduction <= 0) return false;

    this.batches.update((batches) =>
      batches.map((item) =>
        item.id === batch.id ? { ...item, qty: item.qty - deduction } : item
      )
    );
    this.medicines.update((medicines) =>
      medicines.map((medicine) =>
        medicine.id === batch.medicineId
          ? { ...medicine, onHand: Math.max(medicine.onHand - deduction, 0) }
          : medicine
      )
    );

    return true;
  }

  restockBatch(batchId: string, qty: number): boolean {
    const batch = this.batches().find((item) => item.id === batchId);
    if (!batch || qty <= 0) return false;

    this.batches.update((batches) =>
      batches.map((item) =>
        item.id === batch.id ? { ...item, qty: item.qty + qty } : item
      )
    );
    this.medicines.update((medicines) =>
      medicines.map((medicine) =>
        medicine.id === batch.medicineId
          ? { ...medicine, onHand: medicine.onHand + qty }
          : medicine
      )
    );

    return true;
  }

  addMedicine(draft: MedicineDraft): Medicine {
    const medicine: Medicine = {
      ...draft,
      costPrice:
        draft.costPrice ?? Math.round(draft.unitPrice * 0.72 * 100) / 100,
      id: `med-${this.nextMedicineId++}`,
      sku: draft.sku.trim() || `SKU-${this.nextMedicineId}`,
      barcode: draft.barcode.trim() || `89012345${this.nextMedicineId}`
    };

    this.medicines.update((medicines) => [medicine, ...medicines]);
    this.audit.log({
      action: 'Medicine added',
      entity: `${medicine.generic} ${medicine.strength}`,
      detail: `${medicine.form} added to the drug master at ${medicine.unitPrice.toFixed(2)} per unit.`,
      category: 'pricing',
      reference: medicine.sku
    });
    return medicine;
  }

  logAdjustment(draft: AdjustmentDraft, user = 'Yitayew A.'): StockAdjustment | undefined {
    const medicine = this.medicineById(draft.medicineId);
    if (!medicine || draft.qty <= 0) return undefined;

    const batch = this.batches().find((item) => item.id === draft.batchId);
    const adjustment: StockAdjustment = {
      id: `adj-${this.nextAdjustmentId++}`,
      medicineId: draft.medicineId,
      batchNo: batch?.batchNo ?? '—',
      reason: draft.reason,
      qty: draft.qty,
      note: draft.note.trim(),
      loggedAt: new Date().toISOString(),
      user
    };

    this.adjustments.update((adjustments) => [adjustment, ...adjustments]);
    this.medicines.update((medicines) =>
      medicines.map((item) =>
        item.id === medicine.id
          ? { ...item, onHand: Math.max(item.onHand - draft.qty, 0) }
          : item
      )
    );

    if (batch) {
      this.batches.update((batches) =>
        batches.map((item) =>
          item.id === batch.id ? { ...item, qty: Math.max(item.qty - draft.qty, 0) } : item
        )
      );
    }

    this.audit.log({
      action: 'Stock written off',
      entity: `${medicine.generic} ${medicine.strength}`,
      detail: `${draft.qty} units removed — ${draft.reason}${
        batch ? ` from batch ${batch.batchNo}` : ''
      }${adjustment.note ? `. ${adjustment.note}` : '.'}`,
      category: 'write-off',
      severity: draft.reason === 'Breakage' ? 'critical' : 'warning',
      reference: adjustment.id.toUpperCase()
    });

    return adjustment;
  }

  renameSupplier(previousName: string, name: string): number {
    if (!previousName || !name || previousName === name) return 0;
    const affected = this.medicines().filter(
      (medicine) => medicine.supplier === previousName
    ).length;
    if (affected === 0) return 0;

    this.medicines.update((medicines) =>
      medicines.map((medicine) =>
        medicine.supplier === previousName ? { ...medicine, supplier: name } : medicine
      )
    );
    return affected;
  }

  updateMedicinePrice(medicineId: string, unitPrice: number): Medicine | undefined {
    const medicine = this.medicineById(medicineId);
    if (!medicine || !Number.isFinite(unitPrice) || unitPrice <= 0) return undefined;
    if (Math.abs(unitPrice - medicine.unitPrice) < 0.005) return medicine;

    const previous = medicine.unitPrice;
    this.medicines.update((medicines) =>
      medicines.map((item) => (item.id === medicineId ? { ...item, unitPrice } : item))
    );

    this.audit.log({
      action: 'Unit price changed',
      entity: `${medicine.generic} ${medicine.strength}`,
      detail: `Unit price ${
        unitPrice > previous ? 'increased' : 'decreased'
      } from ${previous.toFixed(2)} to ${unitPrice.toFixed(2)}.`,
      category: 'pricing',
      severity: unitPrice > previous ? 'warning' : 'info',
      reference: medicine.sku
    });

    return this.medicineById(medicineId);
  }
}
