import { Injectable, computed, inject, signal } from '@angular/core';
import { Batch, InventoryStore, Medicine, daysUntil, isoDaysFromNow } from './inventory';
import { AuditStore } from './audit';
import { SettingsStore } from './settings';

export type ControlledSchedule = 'Schedule II' | 'Schedule IV';

export type PrescriptionStatus = 'pending' | 'partial' | 'dispensed' | 'cancelled';

export type ReturnDisposition = 'Restock' | 'Quarantine' | 'Destroy';

export type RefundMethod = 'Cash' | 'Original payment' | 'Store credit';

export type DispenseReturnReason =
  | 'Customer changed mind'
  | 'Damaged after sale'
  | 'Wrong item dispensed'
  | 'Recall'
  | 'Adverse reaction';

export interface Doctor {
  id: string;
  name: string;
  specialty: string;
  license: string;
  clinic: string;
  phone: string;
}

export interface Patient {
  id: string;
  code: string;
  name: string;
  age: number;
  sex: 'Female' | 'Male';
  phone: string;
  allergies: string[];
  conditions: string[];
  notes: string;
}

export interface PrescriptionLine {
  id: string;
  medicineId: string;
  qty: number;
  dispensedQty: number;
  instruction: string;
}

export interface Prescription {
  id: string;
  number: string;
  patientId: string;
  doctorId: string;
  issuedAt: string;
  uploadedFile: string | null;
  status: PrescriptionStatus;
  lines: PrescriptionLine[];
  note: string;
}

export interface DispensedLine {
  medicineId: string;
  batchId: string;
  batchNo: string;
  qty: number;
  unitPrice: number;
}

export interface DispenseRecord {
  id: string;
  number: string;
  receiptNumber: string;
  prescriptionId: string;
  patientId: string;
  pharmacist: string;
  dispensedAt: string;
  lines: DispensedLine[];
  subtotal: number;
  taxRate: number;
  tax: number;
  total: number;
}

export interface ControlledEntry {
  id: string;
  medicineId: string;
  schedule: ControlledSchedule;
  direction: 'Dispensed' | 'Returned';
  qty: number;
  patientId: string;
  doctorId: string;
  pharmacist: string;
  prescriptionId: string;
  prescriptionNumber: string;
  dispenseId: string | null;
  loggedAt: string;
  balanceAfter: number;
  note: string;
}

export interface DispenseReturn {
  id: string;
  number: string;
  patientId: string;
  medicineId: string;
  batchId: string;
  batchNo: string;
  qty: number;
  unitPrice: number;
  taxRate: number;
  tax: number;
  refund: number;
  reason: DispenseReturnReason;
  disposition: ReturnDisposition;
  refundMethod: RefundMethod;
  controlled: boolean;
  loggedAt: string;
  loggedBy: string;
  note: string;
}

export interface InteractionWarning {
  level: 'danger' | 'warning';
  title: string;
  detail: string;
}

export interface PatientDraft {
  name: string;
  age: number;
  sex: 'Female' | 'Male';
  phone: string;
  allergies: string;
  conditions: string;
  notes: string;
}

export interface PrescriptionLineDraft {
  medicineId: string;
  qty: number;
  instruction: string;
}

export interface PrescriptionDraft {
  patientId: string;
  doctorId: string;
  issuedAt: string;
  uploadedFile: string;
  note: string;
  lines: PrescriptionLineDraft[];
}

export interface DispenseReturnDraft {
  patientId: string;
  medicineId: string;
  batchId: string;
  batchNo: string;
  qty: number;
  reason: DispenseReturnReason;
  disposition: ReturnDisposition;
  refundMethod: RefundMethod;
  note: string;
}

export interface ReturnableItem {
  medicineId: string;
  batchId: string;
  batchNo: string;
  unitPrice: number;
  taxRate: number;
  dispensed: number;
  returned: number;
  available: number;
}

export const PHARMACISTS = ['Yitayew A.', 'Selam G.', 'Hanna T.'];

export const DISPENSE_RETURN_REASONS: DispenseReturnReason[] = [
  'Customer changed mind',
  'Damaged after sale',
  'Wrong item dispensed',
  'Recall',
  'Adverse reaction'
];

export const REFUND_METHODS: RefundMethod[] = ['Cash', 'Original payment', 'Store credit'];

export const CONTROLLED_MEDICINES: Record<string, ControlledSchedule> = {
  'med-15': 'Schedule II',
  'med-16': 'Schedule IV',
  'med-17': 'Schedule IV'
};

const MS_DAY = 86_400_000;

function stamp(daysAgo: number, hour: number, minute = 0): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function pad(value: number, size: number): string {
  return `${value}`.padStart(size, '0');
}

const DOCTORS: Doctor[] = [
  {
    id: 'doc-01',
    name: 'Dr. Selam Bekele',
    specialty: 'Internal medicine',
    license: 'MD-4421',
    clinic: 'Bethel Medical Center',
    phone: '+251 911 447 220'
  },
  {
    id: 'doc-02',
    name: 'Dr. Abel Tesfaye',
    specialty: 'Paediatrics',
    license: 'MD-3872',
    clinic: "Addis Children's Clinic",
    phone: '+251 912 309 118'
  },
  {
    id: 'doc-03',
    name: 'Dr. Hana Girma',
    specialty: 'Cardiology',
    license: 'MD-5120',
    clinic: 'Cardiac Care Institute',
    phone: '+251 913 662 941'
  },
  {
    id: 'doc-04',
    name: 'Dr. Samuel Yohannes',
    specialty: 'General practice',
    license: 'MD-2964',
    clinic: 'Bole Health Center',
    phone: '+251 914 208 773'
  }
];

const PATIENTS: Patient[] = [
  {
    id: 'pat-01',
    code: 'P-1042',
    name: 'Meron Alemu',
    age: 34,
    sex: 'Female',
    phone: '+251 911 234 567',
    allergies: ['Penicillin'],
    conditions: ['Hypertension'],
    notes: 'Prefers morning pickups.'
  },
  {
    id: 'pat-02',
    code: 'P-1043',
    name: 'Dawit Mekonnen',
    age: 58,
    sex: 'Male',
    phone: '+251 912 880 441',
    allergies: [],
    conditions: ['Type 2 diabetes', 'Hypertension'],
    notes: 'Quarterly HbA1c review.'
  },
  {
    id: 'pat-03',
    code: 'P-1044',
    name: 'Bethlehem Tadesse',
    age: 27,
    sex: 'Female',
    phone: '+251 913 556 208',
    allergies: ['Sulfa', 'NSAIDs'],
    conditions: ['Asthma'],
    notes: ''
  },
  {
    id: 'pat-04',
    code: 'P-1045',
    name: 'Yonas Girma',
    age: 41,
    sex: 'Male',
    phone: '+251 914 771 093',
    allergies: [],
    conditions: [],
    notes: 'Walk-in customer.'
  },
  {
    id: 'pat-05',
    code: 'P-1046',
    name: 'Sofia Abebe',
    age: 9,
    sex: 'Female',
    phone: '+251 911 664 182',
    allergies: ['Penicillin'],
    conditions: [],
    notes: 'Guardian: Rahel Abebe.'
  },
  {
    id: 'pat-06',
    code: 'P-1047',
    name: 'Getachew Bekele',
    age: 66,
    sex: 'Male',
    phone: '+251 915 220 764',
    allergies: [],
    conditions: ['Chronic pain', 'Insomnia'],
    notes: 'Monthly opioid review with Dr. Girma.'
  }
];

const PRESCRIPTIONS: Prescription[] = [
  {
    id: 'rxp-01',
    number: 'RX-2026-0074',
    patientId: 'pat-02',
    doctorId: 'doc-01',
    issuedAt: isoDaysFromNow(0),
    uploadedFile: 'rx-0074-diabetes-scan.jpg',
    status: 'pending',
    lines: [
      { id: 'rxl-01-1', medicineId: 'med-05', qty: 60, dispensedQty: 0, instruction: '850 mg twice daily · 30 days' },
      { id: 'rxl-01-2', medicineId: 'med-03', qty: 20, dispensedQty: 0, instruction: '1 tablet when needed · max 4/day' }
    ],
    note: 'Routine diabetes review. Metformin refill.'
  },
  {
    id: 'rxp-02',
    number: 'RX-2026-0075',
    patientId: 'pat-03',
    doctorId: 'doc-02',
    issuedAt: isoDaysFromNow(0),
    uploadedFile: null,
    status: 'pending',
    lines: [
      { id: 'rxl-02-1', medicineId: 'med-10', qty: 2, dispensedQty: 0, instruction: '2 puffs twice daily · 30 days' },
      { id: 'rxl-02-2', medicineId: 'med-08', qty: 30, dispensedQty: 0, instruction: '1 tablet at night · 30 days' }
    ],
    note: 'Asthma control review with allergy cover.'
  },
  {
    id: 'rxp-03',
    number: 'RX-2026-0076',
    patientId: 'pat-06',
    doctorId: 'doc-03',
    issuedAt: isoDaysFromNow(0),
    uploadedFile: 'rx-0076-pain-plan.pdf',
    status: 'pending',
    lines: [
      { id: 'rxl-03-1', medicineId: 'med-15', qty: 10, dispensedQty: 0, instruction: '1 ampoule IM at clinic · 5 days' },
      { id: 'rxl-03-2', medicineId: 'med-16', qty: 20, dispensedQty: 0, instruction: '1 capsule twice daily · 10 days' }
    ],
    note: 'Post-operative pain plan. Patient on monthly opioid review.'
  },
  {
    id: 'rxp-04',
    number: 'RX-2026-0077',
    patientId: 'pat-01',
    doctorId: 'doc-03',
    issuedAt: isoDaysFromNow(-2),
    uploadedFile: null,
    status: 'partial',
    lines: [
      { id: 'rxl-04-1', medicineId: 'med-09', qty: 20, dispensedQty: 12, instruction: '1 capsule before breakfast · 20 days' }
    ],
    note: 'Patient collected a one-week supply; balance to follow.'
  },
  {
    id: 'rxp-05',
    number: 'RX-2026-0078',
    patientId: 'pat-05',
    doctorId: 'doc-02',
    issuedAt: isoDaysFromNow(-3),
    uploadedFile: 'rx-0078-paediatric.jpg',
    status: 'dispensed',
    lines: [
      { id: 'rxl-05-1', medicineId: 'med-01', qty: 21, dispensedQty: 21, instruction: '1 capsule three times daily · 7 days' }
    ],
    note: 'Guardian counselled on completing the antibiotic course.'
  },
  {
    id: 'rxp-06',
    number: 'RX-2026-0079',
    patientId: 'pat-04',
    doctorId: 'doc-04',
    issuedAt: isoDaysFromNow(-4),
    uploadedFile: null,
    status: 'dispensed',
    lines: [
      { id: 'rxl-06-1', medicineId: 'med-03', qty: 20, dispensedQty: 20, instruction: '1 tablet every 6 hours · 5 days' },
      { id: 'rxl-06-2', medicineId: 'med-11', qty: 30, dispensedQty: 30, instruction: '1 tablet daily · 30 days' }
    ],
    note: ''
  },
  {
    id: 'rxp-07',
    number: 'RX-2026-0080',
    patientId: 'pat-02',
    doctorId: 'doc-01',
    issuedAt: isoDaysFromNow(-6),
    uploadedFile: null,
    status: 'dispensed',
    lines: [
      { id: 'rxl-07-1', medicineId: 'med-05', qty: 60, dispensedQty: 60, instruction: '850 mg twice daily · 30 days' }
    ],
    note: 'Refill dispensed after HbA1c review.'
  },
  {
    id: 'rxp-08',
    number: 'RX-2026-0081',
    patientId: 'pat-06',
    doctorId: 'doc-03',
    issuedAt: isoDaysFromNow(-5),
    uploadedFile: null,
    status: 'cancelled',
    lines: [
      { id: 'rxl-08-1', medicineId: 'med-17', qty: 14, dispensedQty: 0, instruction: '1 tablet at night · 14 days' }
    ],
    note: 'Withdrawn — patient already has an active sedative plan.'
  },
  {
    id: 'rxp-09',
    number: 'RX-2026-0068',
    patientId: 'pat-06',
    doctorId: 'doc-03',
    issuedAt: isoDaysFromNow(-12),
    uploadedFile: 'rx-0068-controlled.jpg',
    status: 'dispensed',
    lines: [
      { id: 'rxl-09-1', medicineId: 'med-15', qty: 20, dispensedQty: 20, instruction: '1 ampoule IM at clinic · 10 days' }
    ],
    note: 'Controlled drug — witnessed and logged in the register.'
  },
  {
    id: 'rxp-10',
    number: 'RX-2026-0071',
    patientId: 'pat-06',
    doctorId: 'doc-03',
    issuedAt: isoDaysFromNow(-8),
    uploadedFile: null,
    status: 'dispensed',
    lines: [
      { id: 'rxl-10-1', medicineId: 'med-16', qty: 30, dispensedQty: 30, instruction: '1 capsule twice daily · 15 days' }
    ],
    note: ''
  },
  {
    id: 'rxp-11',
    number: 'RX-2026-0065',
    patientId: 'pat-06',
    doctorId: 'doc-03',
    issuedAt: isoDaysFromNow(-20),
    uploadedFile: null,
    status: 'dispensed',
    lines: [
      { id: 'rxl-11-1', medicineId: 'med-17', qty: 14, dispensedQty: 14, instruction: '1 tablet at night · 14 days' }
    ],
    note: 'Short course for insomnia while awaiting sleep study.'
  }
];

const DISPENSES: DispenseRecord[] = [
  {
    id: 'dsp-01',
    number: 'DSP-2026-0135',
    receiptNumber: 'RCT-2026-1201',
    prescriptionId: 'rxp-11',
    patientId: 'pat-06',
    pharmacist: 'Hanna T.',
    dispensedAt: stamp(20, 9, 20),
    lines: [
      { medicineId: 'med-17', batchId: 'bat-24', batchNo: 'DIA-2503', qty: 14, unitPrice: 2.1 }
    ],
    subtotal: 29.4,
    taxRate: 0,
    tax: 0,
    total: 29.4
  },
  {
    id: 'dsp-02',
    number: 'DSP-2026-0138',
    receiptNumber: 'RCT-2026-1202',
    prescriptionId: 'rxp-09',
    patientId: 'pat-06',
    pharmacist: 'Selam G.',
    dispensedAt: stamp(12, 11, 5),
    lines: [
      { medicineId: 'med-15', batchId: 'bat-20', batchNo: 'MOR-2504', qty: 20, unitPrice: 38.5 }
    ],
    subtotal: 770,
    taxRate: 0,
    tax: 0,
    total: 770
  },
  {
    id: 'dsp-03',
    number: 'DSP-2026-0140',
    receiptNumber: 'RCT-2026-1203',
    prescriptionId: 'rxp-10',
    patientId: 'pat-06',
    pharmacist: 'Yitayew A.',
    dispensedAt: stamp(8, 15, 40),
    lines: [
      { medicineId: 'med-16', batchId: 'bat-22', batchNo: 'TRA-2505', qty: 30, unitPrice: 3.4 }
    ],
    subtotal: 102,
    taxRate: 0,
    tax: 0,
    total: 102
  },
  {
    id: 'dsp-04',
    number: 'DSP-2026-0141',
    receiptNumber: 'RCT-2026-1204',
    prescriptionId: 'rxp-04',
    patientId: 'pat-01',
    pharmacist: 'Selam G.',
    dispensedAt: stamp(1, 10, 15),
    lines: [
      { medicineId: 'med-09', batchId: 'bat-12', batchNo: 'OMP-2411', qty: 12, unitPrice: 6.4 }
    ],
    subtotal: 76.8,
    taxRate: 0,
    tax: 0,
    total: 76.8
  },
  {
    id: 'dsp-05',
    number: 'DSP-2026-0142',
    receiptNumber: 'RCT-2026-1205',
    prescriptionId: 'rxp-05',
    patientId: 'pat-05',
    pharmacist: 'Selam G.',
    dispensedAt: stamp(3, 9, 35),
    lines: [
      { medicineId: 'med-01', batchId: 'bat-03', batchNo: 'AMX-2504', qty: 21, unitPrice: 4.2 }
    ],
    subtotal: 88.2,
    taxRate: 0,
    tax: 0,
    total: 88.2
  },
  {
    id: 'dsp-06',
    number: 'DSP-2026-0143',
    receiptNumber: 'RCT-2026-1206',
    prescriptionId: 'rxp-06',
    patientId: 'pat-04',
    pharmacist: 'Hanna T.',
    dispensedAt: stamp(4, 16, 10),
    lines: [
      { medicineId: 'med-03', batchId: 'bat-06', batchNo: 'PCM-2504', qty: 20, unitPrice: 1.1 },
      { medicineId: 'med-11', batchId: 'bat-16', batchNo: 'VIT-2506', qty: 30, unitPrice: 1.35 }
    ],
    subtotal: 62.5,
    taxRate: 0,
    tax: 0,
    total: 62.5
  },
  {
    id: 'dsp-07',
    number: 'DSP-2026-0144',
    receiptNumber: 'RCT-2026-1207',
    prescriptionId: 'rxp-07',
    patientId: 'pat-02',
    pharmacist: 'Yitayew A.',
    dispensedAt: stamp(6, 12, 45),
    lines: [
      { medicineId: 'med-05', batchId: 'bat-09', batchNo: 'MET-2503', qty: 60, unitPrice: 2.4 }
    ],
    subtotal: 144,
    taxRate: 0,
    tax: 0,
    total: 144
  }
];

const CONTROLLED_ENTRIES: ControlledEntry[] = [
  {
    id: 'ctl-01',
    medicineId: 'med-15',
    schedule: 'Schedule II',
    direction: 'Dispensed',
    qty: 20,
    patientId: 'pat-06',
    doctorId: 'doc-03',
    pharmacist: 'Selam G.',
    prescriptionId: 'rxp-09',
    prescriptionNumber: 'RX-2026-0068',
    dispenseId: 'dsp-02',
    loggedAt: stamp(12, 11, 5),
    balanceAfter: 40,
    note: 'Witnessed wasting of residual solution.'
  },
  {
    id: 'ctl-02',
    medicineId: 'med-16',
    schedule: 'Schedule IV',
    direction: 'Dispensed',
    qty: 30,
    patientId: 'pat-06',
    doctorId: 'doc-03',
    pharmacist: 'Yitayew A.',
    prescriptionId: 'rxp-10',
    prescriptionNumber: 'RX-2026-0071',
    dispenseId: 'dsp-03',
    loggedAt: stamp(8, 15, 40),
    balanceAfter: 180,
    note: ''
  },
  {
    id: 'ctl-03',
    medicineId: 'med-17',
    schedule: 'Schedule IV',
    direction: 'Dispensed',
    qty: 14,
    patientId: 'pat-06',
    doctorId: 'doc-03',
    pharmacist: 'Hanna T.',
    prescriptionId: 'rxp-11',
    prescriptionNumber: 'RX-2026-0065',
    dispenseId: 'dsp-01',
    loggedAt: stamp(20, 9, 20),
    balanceAfter: 120,
    note: ''
  },
  {
    id: 'ctl-04',
    medicineId: 'med-16',
    schedule: 'Schedule IV',
    direction: 'Returned',
    qty: 5,
    patientId: 'pat-06',
    doctorId: 'doc-03',
    pharmacist: 'Yitayew A.',
    prescriptionId: 'rxp-10',
    prescriptionNumber: 'RX-2026-0071',
    dispenseId: null,
    loggedAt: stamp(6, 14, 20),
    balanceAfter: 180,
    note: 'Patient reported dizziness — quarantined for supplier review.'
  }
];

const DISPENSE_RETURNS: DispenseReturn[] = [
  {
    id: 'drt-01',
    number: 'DRT-2026-0031',
    patientId: 'pat-04',
    medicineId: 'med-03',
    batchId: 'bat-06',
    batchNo: 'PCM-2504',
    qty: 5,
    unitPrice: 1.1,
    taxRate: 0,
    tax: 0,
    refund: 5.5,
    reason: 'Customer changed mind',
    disposition: 'Restock',
    refundMethod: 'Cash',
    controlled: false,
    loggedAt: stamp(2, 17, 5),
    loggedBy: 'Selam G.',
    note: 'Sealed blister returned the same day.'
  },
  {
    id: 'drt-02',
    number: 'DRT-2026-0032',
    patientId: 'pat-05',
    medicineId: 'med-01',
    batchId: 'bat-03',
    batchNo: 'AMX-2504',
    qty: 3,
    unitPrice: 4.2,
    taxRate: 0,
    tax: 0,
    refund: 12.6,
    reason: 'Damaged after sale',
    disposition: 'Quarantine',
    refundMethod: 'Cash',
    controlled: false,
    loggedAt: stamp(1, 18, 10),
    loggedBy: 'Hanna T.',
    note: 'Suspension leaked in transit.'
  },
  {
    id: 'drt-03',
    number: 'DRT-2026-0033',
    patientId: 'pat-06',
    medicineId: 'med-16',
    batchId: 'bat-22',
    batchNo: 'TRA-2505',
    qty: 5,
    unitPrice: 3.4,
    taxRate: 0,
    tax: 0,
    refund: 17,
    reason: 'Adverse reaction',
    disposition: 'Quarantine',
    refundMethod: 'Store credit',
    controlled: true,
    loggedAt: stamp(6, 14, 20),
    loggedBy: 'Yitayew A.',
    note: 'Dizziness reported; held for supplier review.'
  }
];

const INTERACTION_PAIRS: { a: string; b: string; label: string }[] = [
  { a: 'ibuprofen', b: 'diclofenac', label: 'NSAID duplication' },
  { a: 'amoxicillin', b: 'ceftriaxone', label: 'Beta-lactam overlap' },
  { a: 'azithromycin', b: 'ceftriaxone', label: 'QT-prolongation risk' },
  { a: 'tramadol', b: 'morphine sulfate', label: 'Opioid duplication' },
  { a: 'diazepam', b: 'morphine sulfate', label: 'CNS depression risk' }
];

const ALLERGY_TAGS: Record<string, string[]> = {
  'med-01': ['Penicillin'],
  'med-12': ['Penicillin'],
  'med-04': ['NSAIDs'],
  'med-13': ['NSAIDs']
};

@Injectable({ providedIn: 'root' })
export class DispensingStore {
  private nextPatientId = 7;
  private nextPatientCode = 1048;
  private nextPrescriptionId = 12;
  private nextPrescriptionNumber = 82;
  private nextDispenseId = 8;
  private nextDispenseNumber = 145;
  private nextEntryId = 5;
  private nextReturnId = 4;
  private nextReturnNumber = 34;

  private readonly audit = inject(AuditStore);
  private readonly settings = inject(SettingsStore);

  readonly doctors = signal<Doctor[]>(DOCTORS);
  readonly patients = signal<Patient[]>(PATIENTS);
  readonly prescriptions = signal<Prescription[]>(PRESCRIPTIONS);
  readonly dispenses = signal<DispenseRecord[]>(DISPENSES);
  readonly controlledEntries = signal<ControlledEntry[]>(CONTROLLED_ENTRIES);
  readonly returns = signal<DispenseReturn[]>(DISPENSE_RETURNS);

  readonly awaitingCount = computed(
    () => this.prescriptions().filter((rx) => rx.status === 'pending').length
  );

  readonly partialCount = computed(
    () => this.prescriptions().filter((rx) => rx.status === 'partial').length
  );

  readonly weekDispenses = computed(() => {
    const cutoff = Date.now() - 7 * MS_DAY;
    return this.dispenses().filter(
      (record) => new Date(record.dispensedAt).getTime() >= cutoff
    );
  });

  readonly weekUnits = computed(() =>
    this.weekDispenses().reduce(
      (sum, record) => sum + record.lines.reduce((lineSum, line) => lineSum + line.qty, 0),
      0
    )
  );

  readonly weekValue = computed(() =>
    this.weekDispenses().reduce((sum, record) => sum + record.total, 0)
  );

  readonly vatRate = computed(() => this.settings.finance().vatRate);

  refundQuote(
    qty: number,
    unitPrice: number,
    taxRate: number
  ): { net: number; tax: number; total: number } {
    const net = Math.round(qty * unitPrice * 100) / 100;
    const tax = Math.round(((net * taxRate) / 100) * 100) / 100;
    return { net, tax, total: Math.round((net + tax) * 100) / 100 };
  }

  readonly controlledDispensed = computed(() =>
    this.controlledEntries().filter((entry) => entry.direction === 'Dispensed')
  );

  readonly controlledUnits = computed(() =>
    this.controlledDispensed().reduce((sum, entry) => sum + entry.qty, 0)
  );

  readonly controlledDrugCount = computed(
    () => new Set(this.controlledDispensed().map((entry) => entry.medicineId)).size
  );

  readonly returnsValue = computed(() =>
    this.returns().reduce((sum, item) => sum + item.refund, 0)
  );

  readonly quarantineCount = computed(
    () => this.returns().filter((item) => item.disposition !== 'Restock').length
  );

  readonly quarantineValue = computed(() =>
    this.returns()
      .filter((item) => item.disposition !== 'Restock')
      .reduce((sum, item) => sum + item.refund, 0)
  );

  constructor(public readonly inventory: InventoryStore) {}

  patientById(id: string): Patient | undefined {
    return this.patients().find((patient) => patient.id === id);
  }

  doctorById(id: string): Doctor | undefined {
    return this.doctors().find((doctor) => doctor.id === id);
  }

  prescriptionById(id: string): Prescription | undefined {
    return this.prescriptions().find((rx) => rx.id === id);
  }

  controlledSchedule(medicineId: string): ControlledSchedule | undefined {
    return CONTROLLED_MEDICINES[medicineId];
  }

  isControlled(medicineId: string): boolean {
    return !!CONTROLLED_MEDICINES[medicineId];
  }

  statusLabel(status: PrescriptionStatus): string {
    switch (status) {
      case 'pending':
        return 'Awaiting dispensing';
      case 'partial':
        return 'Partially dispensed';
      case 'dispensed':
        return 'Dispensed';
      default:
        return 'Cancelled';
    }
  }

  statusVariant(status: PrescriptionStatus): 'info' | 'warning' | 'success' | 'neutral' {
    switch (status) {
      case 'pending':
        return 'info';
      case 'partial':
        return 'warning';
      case 'dispensed':
        return 'success';
      default:
        return 'neutral';
    }
  }

  outstandingQty(line: PrescriptionLine): number {
    return Math.max(line.qty - line.dispensedQty, 0);
  }

  rxUnits(rx: Prescription): number {
    return rx.lines.reduce((sum, line) => sum + line.qty, 0);
  }

  rxTotal(rx: Prescription): number {
    return rx.lines.reduce(
      (sum, line) => sum + line.qty * (this.inventory.medicineById(line.medicineId)?.unitPrice ?? 0),
      0
    );
  }

  activeForPatient(patientId: string): Prescription[] {
    return this.prescriptions().filter(
      (rx) =>
        rx.patientId === patientId && (rx.status === 'pending' || rx.status === 'partial')
    );
  }

  dispensesForPatient(patientId: string): DispenseRecord[] {
    return this.dispenses()
      .filter((record) => record.patientId === patientId)
      .sort((a, b) => b.dispensedAt.localeCompare(a.dispensedAt));
  }

  lastDispensedAt(patientId: string): string | null {
    return this.dispensesForPatient(patientId)[0]?.dispensedAt ?? null;
  }

  planAllocation(medicineId: string, qty: number): { batch: Batch; qty: number }[] {
    let remaining = Math.max(qty, 0);
    const plan: { batch: Batch; qty: number }[] = [];

    for (const batch of this.inventory.batchesFor(medicineId)) {
      if (remaining <= 0) break;
      if (batch.quarantined || daysUntil(batch.expiry) < 0 || batch.qty <= 0) continue;
      const take = Math.min(batch.qty, remaining);
      plan.push({ batch, qty: take });
      remaining -= take;
    }

    return plan;
  }

  availableUnits(medicineId: string): number {
    return this.inventory
      .batchesFor(medicineId)
      .filter((batch) => !batch.quarantined && daysUntil(batch.expiry) >= 0)
      .reduce((sum, batch) => sum + batch.qty, 0);
  }

  shortages(rx: Prescription): { line: PrescriptionLine; missing: number }[] {
    return rx.lines
      .filter((line) => this.outstandingQty(line) > 0)
      .map((line) => ({
        line,
        missing: Math.max(this.outstandingQty(line) - this.availableUnits(line.medicineId), 0)
      }))
      .filter((entry) => entry.missing > 0);
  }

  canDispense(rx: Prescription): boolean {
    return (
      (rx.status === 'pending' || rx.status === 'partial') && this.shortages(rx).length === 0
    );
  }

  warnings(patientId: string, medicineIds: string[], excludeRxId?: string): InteractionWarning[] {
    const warnings: InteractionWarning[] = [];
    const patient = this.patientById(patientId);
    const medicines = medicineIds
      .map((id) => this.inventory.medicineById(id))
      .filter((medicine): medicine is Medicine => !!medicine);

    if (patient) {
      for (const medicine of medicines) {
        const tags = ALLERGY_TAGS[medicine.id] ?? [];
        const match = patient.allergies.find((allergy) =>
          tags.some((tag) => tag.toLowerCase() === allergy.toLowerCase())
        );
        if (match) {
          warnings.push({
            level: 'danger',
            title: `${medicine.brand} conflicts with recorded ${match} allergy`,
            detail: `${patient.name} is flagged for ${match}. Confirm with the prescriber before dispensing.`
          });
        }
      }
    }

    for (const medicine of medicines) {
      const recent = this.dispenses().find(
        (record) =>
          record.patientId === patientId &&
          record.prescriptionId !== excludeRxId &&
          new Date(record.dispensedAt).getTime() >= Date.now() - 14 * MS_DAY &&
          record.lines.some((line) => line.medicineId === medicine.id)
      );
      if (recent) {
        warnings.push({
          level: 'warning',
          title: `Duplicate therapy — ${medicine.brand} dispensed within 14 days`,
          detail: `Last supplied on ${recent.number}. Check the current dose before dispensing again.`
        });
      }

      const active = this.prescriptions().find(
        (rx) =>
          rx.id !== excludeRxId &&
          rx.patientId === patientId &&
          (rx.status === 'pending' || rx.status === 'partial') &&
          rx.lines.some((line) => line.medicineId === medicine.id)
      );
      if (active) {
        warnings.push({
          level: 'warning',
          title: `Active prescription ${active.number} contains ${medicine.brand}`,
          detail: 'Two open prescriptions for the same medicine may be a duplicate.'
        });
      }
    }

    for (let i = 0; i < medicines.length; i += 1) {
      for (let j = i + 1; j < medicines.length; j += 1) {
        const first = medicines[i].generic.toLowerCase();
        const second = medicines[j].generic.toLowerCase();
        const pair = INTERACTION_PAIRS.find(
          (entry) =>
            (entry.a === first && entry.b === second) ||
            (entry.a === second && entry.b === first)
        );
        if (pair) {
          warnings.push({
            level: 'warning',
            title: `${pair.label}: ${medicines[i].brand} + ${medicines[j].brand}`,
            detail: 'Combination needs pharmacist review before the prescription is released.'
          });
        }
      }
    }

    const seen = new Set<string>();
    return warnings.filter((warning) => {
      const key = `${warning.title}|${warning.detail}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  addPatient(draft: PatientDraft): Patient | undefined {
    if (!draft.name.trim() || !draft.phone.trim() || draft.age <= 0) return undefined;

    const patient: Patient = {
      id: `pat-${pad(this.nextPatientId++, 2)}`,
      code: `P-${this.nextPatientCode++}`,
      name: draft.name.trim(),
      age: draft.age,
      sex: draft.sex,
      phone: draft.phone.trim(),
      allergies: draft.allergies
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      conditions: draft.conditions
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      notes: draft.notes.trim()
    };

    this.patients.update((patients) => [patient, ...patients]);
    return patient;
  }

  updatePatient(patientId: string, draft: PatientDraft): Patient | undefined {
    const existing = this.patientById(patientId);
    if (!existing || !draft.name.trim() || !draft.phone.trim() || draft.age <= 0) {
      return undefined;
    }

    const patient: Patient = {
      ...existing,
      name: draft.name.trim(),
      age: draft.age,
      sex: draft.sex,
      phone: draft.phone.trim(),
      allergies: draft.allergies
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      conditions: draft.conditions
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      notes: draft.notes.trim()
    };

    this.patients.update((patients) =>
      patients.map((item) => (item.id === patient.id ? patient : item))
    );
    return patient;
  }

  addPrescription(draft: PrescriptionDraft): Prescription | undefined {
    if (!this.patientById(draft.patientId) || !this.doctorById(draft.doctorId)) return undefined;

    const lines = draft.lines
      .filter(
        (line) =>
          this.inventory.medicineById(line.medicineId) && line.qty > 0
      )
      .map((line, index) => ({
        id: `rxl-${this.nextPrescriptionId}-${index + 1}`,
        medicineId: line.medicineId,
        qty: line.qty,
        dispensedQty: 0,
        instruction: line.instruction.trim() || 'As directed by prescriber'
      }));

    if (lines.length === 0) return undefined;

    const prescription: Prescription = {
      id: `rxp-${pad(this.nextPrescriptionId++, 2)}`,
      number: `RX-2026-${pad(this.nextPrescriptionNumber++, 4)}`,
      patientId: draft.patientId,
      doctorId: draft.doctorId,
      issuedAt: draft.issuedAt || isoDaysFromNow(0),
      uploadedFile: draft.uploadedFile.trim() || null,
      status: 'pending',
      lines,
      note: draft.note.trim()
    };

    this.prescriptions.update((prescriptions) => [prescription, ...prescriptions]);
    return prescription;
  }

  cancelPrescription(prescriptionId: string): boolean {
    const rx = this.prescriptionById(prescriptionId);
    if (!rx || rx.status !== 'pending') return false;

    this.prescriptions.update((prescriptions) =>
      prescriptions.map((item) =>
        item.id === rx.id ? { ...item, status: 'cancelled' } : item
      )
    );
    return true;
  }

  dispense(prescriptionId: string, pharmacist: string): DispenseRecord | undefined {
    const rx = this.prescriptionById(prescriptionId);
    if (!rx || (rx.status !== 'pending' && rx.status !== 'partial')) return undefined;
    if (this.shortages(rx).length > 0) return undefined;

    const lines = rx.lines.map((line) => ({ ...line }));
    const collected: DispensedLine[] = [];

    for (const line of lines) {
      const outstanding = this.outstandingQty(line);
      if (outstanding <= 0) continue;

      const medicine = this.inventory.medicineById(line.medicineId);
      for (const allocation of this.planAllocation(line.medicineId, outstanding)) {
        if (!this.inventory.deductBatch(allocation.batch.id, allocation.qty)) continue;
        collected.push({
          medicineId: line.medicineId,
          batchId: allocation.batch.id,
          batchNo: allocation.batch.batchNo,
          qty: allocation.qty,
          unitPrice: medicine?.unitPrice ?? 0
        });
        line.dispensedQty += allocation.qty;
      }
    }

    if (collected.length === 0) return undefined;

    const subtotal = collected.reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
    const tax = this.settings.taxOn(subtotal);

    const record: DispenseRecord = {
      id: `dsp-${pad(this.nextDispenseId++, 2)}`,
      number: `DSP-2026-${pad(this.nextDispenseNumber++, 4)}`,
      receiptNumber: this.settings.takeReceiptNumber(),
      prescriptionId: rx.id,
      patientId: rx.patientId,
      pharmacist,
      dispensedAt: new Date().toISOString(),
      lines: collected,
      subtotal,
      taxRate: this.settings.finance().vatRate,
      tax,
      total: Math.round((subtotal + tax) * 100) / 100
    };

    this.dispenses.update((records) => [record, ...records]);

    const complete = lines.every((line) => line.dispensedQty >= line.qty);
    this.prescriptions.update((prescriptions) =>
      prescriptions.map((item) =>
        item.id === rx.id
          ? { ...item, lines, status: complete ? 'dispensed' : 'partial' }
          : item
      )
    );

    const byMedicine = new Map<string, number>();
    for (const line of collected) {
      byMedicine.set(line.medicineId, (byMedicine.get(line.medicineId) ?? 0) + line.qty);
    }

    const entries: ControlledEntry[] = [];
    byMedicine.forEach((qty, medicineId) => {
      const schedule = CONTROLLED_MEDICINES[medicineId];
      if (!schedule) return;
      entries.push({
        id: `ctl-${pad(this.nextEntryId++, 2)}`,
        medicineId,
        schedule,
        direction: 'Dispensed',
        qty,
        patientId: rx.patientId,
        doctorId: rx.doctorId,
        pharmacist,
        prescriptionId: rx.id,
        prescriptionNumber: rx.number,
        dispenseId: record.id,
        loggedAt: record.dispensedAt,
        balanceAfter: this.inventory.medicineById(medicineId)?.onHand ?? 0,
        note: ''
      });
    });

    if (entries.length > 0) {
      this.controlledEntries.update((list) => [...entries, ...list]);
      const patientName = this.patientById(rx.patientId)?.name ?? 'Unknown patient';
      for (const entry of entries) {
        const medicine = this.inventory.medicineById(entry.medicineId);
        this.audit.log({
          action: 'Controlled medicine dispensed',
          entity: medicine ? `${medicine.generic} ${medicine.strength}` : entry.medicineId,
          detail: `${entry.qty} units dispensed on ${rx.number} to ${patientName} (${entry.schedule}).`,
          category: 'controlled',
          severity: entry.schedule === 'Schedule II' ? 'critical' : 'warning',
          reference: record.number
        });
      }
    }

    return record;
  }

  returnableItems(patientId: string): ReturnableItem[] {
    const items = new Map<string, ReturnableItem>();

    for (const record of this.dispenses()) {
      if (record.patientId !== patientId) continue;
      for (const line of record.lines) {
        const key = `${line.medicineId}:${line.batchId}`;
        const item = items.get(key) ?? {
          medicineId: line.medicineId,
          batchId: line.batchId,
          batchNo: line.batchNo,
          unitPrice: line.unitPrice,
          taxRate: 0,
          dispensed: 0,
          returned: 0,
          available: 0
        };
        item.dispensed += line.qty;
        item.taxRate = Math.max(item.taxRate, record.taxRate);
        items.set(key, item);
      }
    }

    for (const item of this.returns()) {
      if (item.patientId !== patientId) continue;
      const record = items.get(`${item.medicineId}:${item.batchId}`);
      if (record) record.returned += item.qty;
    }

    return [...items.values()]
      .map((item) => ({ ...item, available: item.dispensed - item.returned }))
      .filter((item) => item.available > 0);
  }

  logReturn(draft: DispenseReturnDraft, user = 'Yitayew A.'): DispenseReturn | undefined {
    if (!this.patientById(draft.patientId) || draft.qty <= 0) return undefined;

    const item = this.returnableItems(draft.patientId).find(
      (entry) => entry.medicineId === draft.medicineId && entry.batchId === draft.batchId
    );
    if (!item || draft.qty > item.available) return undefined;

    const controlled = this.isControlled(draft.medicineId);
    if (controlled && draft.disposition === 'Restock') return undefined;

    const medicine = this.inventory.medicineById(draft.medicineId);
    const unitPrice = medicine?.unitPrice ?? item.unitPrice;
    const quote = this.refundQuote(draft.qty, unitPrice, item.taxRate);
    const record: DispenseReturn = {
      id: `drt-${pad(this.nextReturnId++, 2)}`,
      number: `DRT-2026-${pad(this.nextReturnNumber++, 4)}`,
      patientId: draft.patientId,
      medicineId: draft.medicineId,
      batchId: draft.batchId,
      batchNo: item.batchNo,
      qty: draft.qty,
      unitPrice,
      taxRate: item.taxRate,
      tax: quote.tax,
      refund: quote.total,
      reason: draft.reason,
      disposition: draft.disposition,
      refundMethod: draft.refundMethod,
      controlled,
      loggedAt: new Date().toISOString(),
      loggedBy: user,
      note: draft.note.trim()
    };

    if (draft.disposition === 'Restock') {
      this.inventory.restockBatch(draft.batchId, draft.qty);
    }

    this.returns.update((returns) => [record, ...returns]);

    if (controlled) {
      this.controlledEntries.update((entries) => [
        {
          id: `ctl-${pad(this.nextEntryId++, 2)}`,
          medicineId: draft.medicineId,
          schedule: CONTROLLED_MEDICINES[draft.medicineId],
          direction: 'Returned',
          qty: draft.qty,
          patientId: draft.patientId,
          doctorId:
            this.prescriptions().find((rx) =>
              rx.lines.some((line) => line.medicineId === draft.medicineId)
            )?.doctorId ?? '',
          pharmacist: user,
          prescriptionId: '',
          prescriptionNumber: '',
          dispenseId: null,
          loggedAt: record.loggedAt,
          balanceAfter: this.inventory.medicineById(draft.medicineId)?.onHand ?? 0,
          note: `${draft.disposition} on customer return.`
        },
        ...entries
      ]);
    }

    this.audit.log({
      action: controlled ? 'Controlled return recorded' : 'Customer return recorded',
      entity: medicine ? `${medicine.generic} ${medicine.strength}` : draft.medicineId,
      detail: `${record.qty} units returned by ${
        this.patientById(draft.patientId)?.name ?? 'patient'
      } — ${this.disposeLabel(draft.disposition)} (${draft.reason}).`,
      category: controlled ? 'controlled' : draft.disposition === 'Restock' ? 'pricing' : 'write-off',
      severity: controlled ? 'warning' : 'info',
      reference: record.number
    });

    return record;
  }

  disposeLabel(disposition: ReturnDisposition): string {
    if (disposition === 'Restock') return 'Returned to stock';
    return disposition === 'Quarantine' ? 'Quarantined' : 'Destroyed';
  }

  dispositionVariant(disposition: ReturnDisposition): 'success' | 'warning' | 'danger' {
    if (disposition === 'Restock') return 'success';
    return disposition === 'Quarantine' ? 'warning' : 'danger';
  }
}
