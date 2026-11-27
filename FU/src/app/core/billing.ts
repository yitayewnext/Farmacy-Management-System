import { Injectable, computed, inject, signal } from '@angular/core';
import { AuditStore } from './audit';
import { InventoryStore, daysUntil, isoDaysFromNow, loggedAt } from './inventory';
import { SettingsStore } from './settings';

const MS_DAY = 86_400_000;

export type PayerType = 'Insurer' | 'Third-party administrator' | 'Corporate scheme';

export type PolicyStatus = 'Verified' | 'Pending' | 'Expired';

export type ClaimStatus =
  | 'Draft'
  | 'Submitted'
  | 'In review'
  | 'Approved'
  | 'Partially approved'
  | 'Rejected'
  | 'Paid';

export type InvoiceStatus =
  | 'Paid'
  | 'Part paid'
  | 'Outstanding'
  | 'Overdue'
  | 'On account'
  | 'Covered'
  | 'Void';

export type PaymentMethod =
  | 'Cash'
  | 'Card'
  | 'Mobile money'
  | 'Bank transfer'
  | 'Insurance settlement';

export type AccountType = 'Corporate' | 'Regular patient';

export type CreditState = 'ok' | 'near' | 'over';

export type RefillState = 'overdue' | 'due' | 'upcoming';

export interface Payer {
  id: string;
  code: string;
  name: string;
  type: PayerType;
  contactPerson: string;
  phone: string;
  email: string;
  defaultCopay: number;
  settlementDays: number;
  notes: string;
}

export interface Policy {
  id: string;
  number: string;
  payerId: string;
  customerId: string;
  memberId: string;
  plan: string;
  copay: number;
  annualLimit: number;
  usedAmount: number;
  validUntil: string;
  status: Exclude<PolicyStatus, 'Expired'>;
  verifiedAt: string | null;
  note: string;
}

export interface Claim {
  id: string;
  number: string;
  invoiceId: string;
  payerId: string;
  policyId: string | null;
  customerId: string | null;
  claimed: number;
  approved: number;
  status: ClaimStatus;
  createdAt: string;
  submittedAt: string | null;
  settledAt: string | null;
  note: string;
}

export interface InvoiceLine {
  medicineId: string;
  qty: number;
  unitPrice: number;
}

export interface Invoice {
  id: string;
  number: string;
  customerId: string | null;
  customerName: string;
  payerId: string | null;
  policyId: string | null;
  lines: InvoiceLine[];
  subtotal: number;
  taxRate: number;
  tax: number;
  coverage: number;
  patientDue: number;
  paid: number;
  onAccount: boolean;
  issuedAt: string;
  dueAt: string;
  note: string;
  stockTaken?: { batchId: string; qty: number }[];
  voidedAt?: string | null;
  voidReason?: string;
}

export interface PaymentAllocation {
  invoiceId: string;
  amount: number;
}

export interface Payment {
  id: string;
  number: string;
  invoiceId: string | null;
  accountId: string | null;
  claimId: string | null;
  appliedTo: PaymentAllocation[];
  payerName: string;
  amount: number;
  method: PaymentMethod;
  receivedAt: string;
  receivedBy: string;
  note: string;
}

export interface CustomerAccount {
  id: string;
  code: string;
  type: AccountType;
  name: string;
  contact: string;
  phone: string;
  creditLimit: number;
  balance: number;
  openingBalance: number;
  termsDays: number;
  patientId?: string;
  notes: string;
  openedAt: string;
}

export interface ChronicMedication {
  id: string;
  accountId: string;
  medicineId: string;
  dose: string;
  refillEveryDays: number;
  nextRefill: string;
  lastRefilledAt: string;
  note: string;
}

export interface PayerDraft {
  name: string;
  type: PayerType;
  contactPerson: string;
  phone: string;
  email: string;
  defaultCopay: number;
  settlementDays: number;
  notes: string;
}

export interface PolicyDraft {
  customerId: string;
  payerId: string;
  plan: string;
  memberId: string;
  copay: number;
  annualLimit: number;
  validUntil: string;
  note: string;
}

export interface AccountDraft {
  name: string;
  type: AccountType;
  contact: string;
  phone: string;
  creditLimit: number;
  termsDays: number;
  notes: string;
}

export interface InvoiceLineDraft {
  medicineId: string;
  qty: number;
}

export interface InvoiceDraft {
  customerId: string;
  walkInName: string;
  payerId: string;
  policyId: string;
  onAccount: boolean;
  lines: InvoiceLineDraft[];
  note: string;
}

export interface StockShortage {
  medicineId: string;
  name: string;
  required: number;
  sellable: number;
}

export interface PaymentDraft {
  amount: number;
  method: PaymentMethod;
  note: string;
}

export interface ChronicDraft {
  medicineId: string;
  dose: string;
  refillEveryDays: number;
  nextRefill: string;
  note: string;
}

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'Card',
  'Mobile money',
  'Bank transfer',
  'Insurance settlement'
];

export const PAYER_TYPES: PayerType[] = [
  'Insurer',
  'Third-party administrator',
  'Corporate scheme'
];

export const ACCOUNT_TYPES: AccountType[] = ['Corporate', 'Regular patient'];

const PAYERS: Payer[] = [
  {
    id: 'pay-01',
    code: 'NYL-001',
    name: 'Nyala Insurance',
    type: 'Insurer',
    contactPerson: 'Tsegaye Bekele',
    phone: '+251 11 551 2030',
    email: 'claims@nyala.example',
    defaultCopay: 20,
    settlementDays: 30,
    notes: 'Direct billing on verified outpatient policies.'
  },
  {
    id: 'pay-02',
    code: 'AWS-014',
    name: 'Awash Insurance',
    type: 'Insurer',
    contactPerson: 'Meseret Kebede',
    phone: '+251 11 557 4478',
    email: 'health@awash.example',
    defaultCopay: 15,
    settlementDays: 30,
    notes: 'Family and group health cover.'
  },
  {
    id: 'pay-03',
    code: 'EAT-220',
    name: 'East Africa TPA',
    type: 'Third-party administrator',
    contactPerson: 'Samuel Abebe',
    phone: '+251 11 618 9022',
    email: 'admin@eastafrica-tpa.example',
    defaultCopay: 10,
    settlementDays: 21,
    notes: 'Corporate staff schemes, weekly claim batch.'
  },
  {
    id: 'pay-04',
    code: 'ZEM-032',
    name: 'Zemen Corporate Scheme',
    type: 'Corporate scheme',
    contactPerson: 'Rahel Wondimu',
    phone: '+251 11 466 1188',
    email: 'scheme@zemen.example',
    defaultCopay: 30,
    settlementDays: 45,
    notes: 'Fleet driver cover — slow settlement cycle.'
  },
  {
    id: 'pay-05',
    code: 'BEZ-109',
    name: 'Beza Health TPA',
    type: 'Third-party administrator',
    contactPerson: 'Fikru Mengistu',
    phone: '+251 11 470 5561',
    email: 'claims@beza.example',
    defaultCopay: 25,
    settlementDays: 30,
    notes: 'Clinic supply plan, eligibility checks required.'
  }
];

const ACCOUNTS: CustomerAccount[] = [
  {
    id: 'cus-01',
    code: 'ACC-1001',
    type: 'Corporate',
    name: 'Addis Trading PLC',
    contact: 'Hana Girma',
    phone: '+251 91 144 8820',
    creditLimit: 150000,
    balance: 48250,
    openingBalance: 47508,
    termsDays: 30,
    notes: 'Staff scheme — monthly statement.',
    openedAt: loggedAt(420)
  },
  {
    id: 'cus-02',
    code: 'ACC-1002',
    type: 'Corporate',
    name: 'Blue Nile Logistics',
    contact: 'Yonas Tadesse',
    phone: '+251 92 330 7741',
    creditLimit: 90000,
    balance: 86400,
    openingBalance: 86074,
    termsDays: 30,
    notes: 'High usage — review limit at quarter end.',
    openedAt: loggedAt(380)
  },
  {
    id: 'cus-03',
    code: 'ACC-1003',
    type: 'Corporate',
    name: 'Hiwot Pediatric Clinic',
    contact: 'Dr. Hiwot Alemu',
    phone: '+251 91 222 6640',
    creditLimit: 60000,
    balance: 12800,
    openingBalance: 12084,
    termsDays: 45,
    notes: 'Clinic replenishment account.',
    openedAt: loggedAt(300)
  },
  {
    id: 'cus-04',
    code: 'ACC-1004',
    type: 'Regular patient',
    name: 'Meron Tesfaye',
    contact: 'Meron Tesfaye',
    phone: '+251 91 555 0192',
    creditLimit: 5000,
    balance: 1850,
    openingBalance: 1850,
    termsDays: 14,
    patientId: 'pat-01',
    notes: 'Chronic hypertension — monthly refill.',
    openedAt: loggedAt(260)
  },
  {
    id: 'cus-05',
    code: 'ACC-1005',
    type: 'Regular patient',
    name: 'Getachew Bekele',
    contact: 'Getachew Bekele',
    phone: '+251 91 771 3345',
    creditLimit: 4000,
    balance: 3900,
    openingBalance: 3900,
    termsDays: 14,
    patientId: 'pat-06',
    notes: 'Diabetes and chronic pain.',
    openedAt: loggedAt(200)
  },
  {
    id: 'cus-06',
    code: 'ACC-1006',
    type: 'Regular patient',
    name: 'Sofia Alemu',
    contact: 'Sofia Alemu',
    phone: '+251 91 808 2214',
    creditLimit: 3000,
    balance: 0,
    openingBalance: 0,
    termsDays: 14,
    patientId: 'pat-05',
    notes: 'Asthma — refill reminders on.',
    openedAt: loggedAt(150)
  }
];

const POLICIES: Policy[] = [
  {
    id: 'pol-01',
    number: 'POL-2026-0041',
    payerId: 'pay-01',
    customerId: 'cus-04',
    memberId: 'NYL-88214',
    plan: 'Silver outpatient',
    copay: 20,
    annualLimit: 30000,
    usedAmount: 8400,
    validUntil: isoDaysFromNow(240),
    status: 'Verified',
    verifiedAt: loggedAt(32),
    note: ''
  },
  {
    id: 'pol-02',
    number: 'POL-2026-0042',
    payerId: 'pay-01',
    customerId: 'cus-05',
    memberId: 'NYL-90117',
    plan: 'Gold chronic care',
    copay: 10,
    annualLimit: 50000,
    usedAmount: 14200,
    validUntil: isoDaysFromNow(20),
    status: 'Verified',
    verifiedAt: loggedAt(40),
    note: 'Expires in under a month — renewal queued.'
  },
  {
    id: 'pol-03',
    number: 'POL-2026-0043',
    payerId: 'pay-02',
    customerId: 'cus-06',
    memberId: 'AWS-55102',
    plan: 'Family health',
    copay: 15,
    annualLimit: 25000,
    usedAmount: 5300,
    validUntil: isoDaysFromNow(330),
    status: 'Verified',
    verifiedAt: loggedAt(70),
    note: ''
  },
  {
    id: 'pol-04',
    number: 'POL-2026-0044',
    payerId: 'pay-03',
    customerId: 'cus-01',
    memberId: 'EAT-C-0778',
    plan: 'Corporate staff scheme',
    copay: 25,
    annualLimit: 120000,
    usedAmount: 38000,
    validUntil: isoDaysFromNow(180),
    status: 'Verified',
    verifiedAt: loggedAt(20),
    note: ''
  },
  {
    id: 'pol-05',
    number: 'POL-2026-0045',
    payerId: 'pay-04',
    customerId: 'cus-02',
    memberId: 'ZEM-3391',
    plan: 'Fleet driver cover',
    copay: 30,
    annualLimit: 80000,
    usedAmount: 61500,
    validUntil: isoDaysFromNow(-10),
    status: 'Verified',
    verifiedAt: loggedAt(365),
    note: 'Renewal invoice sent to scheme.'
  },
  {
    id: 'pol-06',
    number: 'POL-2026-0046',
    payerId: 'pay-05',
    customerId: 'cus-03',
    memberId: 'BEZ-7720',
    plan: 'Clinic supply plan',
    copay: 25,
    annualLimit: 40000,
    usedAmount: 0,
    validUntil: isoDaysFromNow(365),
    status: 'Pending',
    verifiedAt: null,
    note: 'Awaiting eligibility confirmation from TPA.'
  }
];

const INVOICES: Invoice[] = [
  {
    id: 'inv-10',
    number: 'INV-2026-0434',
    customerId: 'cus-04',
    customerName: 'Meron Tesfaye',
    payerId: 'pay-01',
    policyId: 'pol-01',
    lines: [
      { medicineId: 'med-06', qty: 30, unitPrice: 3.1 },
      { medicineId: 'med-09', qty: 30, unitPrice: 6.4 }
    ],
    subtotal: 285,
    taxRate: 0,
    tax: 0,
    coverage: 57,
    patientDue: 228,
    paid: 228,
    onAccount: false,
    issuedAt: loggedAt(0),
    dueAt: isoDaysFromNow(0),
    note: 'Monthly hypertension refill.'
  },
  {
    id: 'inv-09',
    number: 'INV-2026-0433',
    customerId: 'cus-06',
    customerName: 'Sofia Alemu',
    payerId: 'pay-02',
    policyId: 'pol-03',
    lines: [
      { medicineId: 'med-10', qty: 1, unitPrice: 145 },
      { medicineId: 'med-08', qty: 20, unitPrice: 2.2 }
    ],
    subtotal: 189,
    taxRate: 0,
    tax: 0,
    coverage: 28,
    patientDue: 161,
    paid: 161,
    onAccount: false,
    issuedAt: loggedAt(1),
    dueAt: isoDaysFromNow(0),
    note: 'Inhaler replacement.'
  },
  {
    id: 'inv-08',
    number: 'INV-2026-0431',
    customerId: 'cus-01',
    customerName: 'Addis Trading PLC',
    payerId: 'pay-03',
    policyId: 'pol-04',
    lines: [
      { medicineId: 'med-12', qty: 20, unitPrice: 28.5 },
      { medicineId: 'med-01', qty: 100, unitPrice: 4.2 }
    ],
    subtotal: 990,
    taxRate: 0,
    tax: 0,
    coverage: 248,
    patientDue: 742,
    paid: 0,
    onAccount: true,
    issuedAt: loggedAt(3),
    dueAt: isoDaysFromNow(27),
    note: 'Staff clinic replenishment.'
  },
  {
    id: 'inv-07',
    number: 'INV-2026-0429',
    customerId: 'cus-05',
    customerName: 'Getachew Bekele',
    payerId: 'pay-01',
    policyId: 'pol-02',
    lines: [
      { medicineId: 'med-05', qty: 90, unitPrice: 2.4 },
      { medicineId: 'med-16', qty: 20, unitPrice: 3.4 }
    ],
    subtotal: 284,
    taxRate: 0,
    tax: 0,
    coverage: 28,
    patientDue: 256,
    paid: 100,
    onAccount: false,
    issuedAt: loggedAt(4),
    dueAt: isoDaysFromNow(10),
    note: 'Diabetes refill — part payment at counter.'
  },
  {
    id: 'inv-06',
    number: 'INV-2026-0427',
    customerId: 'cus-02',
    customerName: 'Blue Nile Logistics',
    payerId: 'pay-04',
    policyId: 'pol-05',
    lines: [
      { medicineId: 'med-13', qty: 120, unitPrice: 2.05 },
      { medicineId: 'med-03', qty: 200, unitPrice: 1.1 }
    ],
    subtotal: 466,
    taxRate: 0,
    tax: 0,
    coverage: 140,
    patientDue: 326,
    paid: 0,
    onAccount: true,
    issuedAt: loggedAt(6),
    dueAt: isoDaysFromNow(24),
    note: 'Driver first-aid kits.'
  },
  {
    id: 'inv-05',
    number: 'INV-2026-0426',
    customerId: null,
    customerName: 'Walk-in · Selam H.',
    payerId: null,
    policyId: null,
    lines: [
      { medicineId: 'med-03', qty: 30, unitPrice: 1.1 },
      { medicineId: 'med-11', qty: 20, unitPrice: 1.35 }
    ],
    subtotal: 60,
    taxRate: 0,
    tax: 0,
    coverage: 0,
    patientDue: 60,
    paid: 0,
    onAccount: false,
    issuedAt: loggedAt(5),
    dueAt: isoDaysFromNow(-2),
    note: 'Counter sale — balance not collected.'
  },
  {
    id: 'inv-04',
    number: 'INV-2026-0424',
    customerId: 'cus-03',
    customerName: 'Hiwot Pediatric Clinic',
    payerId: 'pay-05',
    policyId: 'pol-06',
    lines: [
      { medicineId: 'med-10', qty: 4, unitPrice: 145 },
      { medicineId: 'med-02', qty: 30, unitPrice: 12.5 }
    ],
    subtotal: 955,
    taxRate: 0,
    tax: 0,
    coverage: 239,
    patientDue: 716,
    paid: 0,
    onAccount: true,
    issuedAt: loggedAt(7),
    dueAt: isoDaysFromNow(38),
    note: 'Nebuliser clinic stock.'
  },
  {
    id: 'inv-03',
    number: 'INV-2026-0421',
    customerId: 'cus-06',
    customerName: 'Sofia Alemu',
    payerId: null,
    policyId: null,
    lines: [
      { medicineId: 'med-11', qty: 60, unitPrice: 1.35 },
      { medicineId: 'med-03', qty: 40, unitPrice: 1.1 }
    ],
    subtotal: 125,
    taxRate: 0,
    tax: 0,
    coverage: 0,
    patientDue: 125,
    paid: 125,
    onAccount: false,
    issuedAt: loggedAt(9),
    dueAt: isoDaysFromNow(0),
    note: ''
  },
  {
    id: 'inv-02',
    number: 'INV-2026-0418',
    customerId: 'cus-04',
    customerName: 'Meron Tesfaye',
    payerId: 'pay-01',
    policyId: 'pol-01',
    lines: [
      { medicineId: 'med-03', qty: 30, unitPrice: 1.1 },
      { medicineId: 'med-08', qty: 15, unitPrice: 2.2 }
    ],
    subtotal: 66,
    taxRate: 0,
    tax: 0,
    coverage: 13,
    patientDue: 53,
    paid: 0,
    onAccount: false,
    issuedAt: loggedAt(11),
    dueAt: isoDaysFromNow(-2),
    note: ''
  },
  {
    id: 'inv-01',
    number: 'INV-2026-0414',
    customerId: 'cus-05',
    customerName: 'Getachew Bekele',
    payerId: 'pay-01',
    policyId: 'pol-02',
    lines: [{ medicineId: 'med-16', qty: 30, unitPrice: 3.4 }],
    subtotal: 102,
    taxRate: 0,
    tax: 0,
    coverage: 10,
    patientDue: 92,
    paid: 92,
    onAccount: false,
    issuedAt: loggedAt(14),
    dueAt: isoDaysFromNow(-4),
    note: ''
  }
];

const CLAIMS: Claim[] = [
  {
    id: 'clm-01',
    number: 'CLM-2026-0198',
    invoiceId: 'inv-10',
    payerId: 'pay-01',
    policyId: 'pol-01',
    customerId: 'cus-04',
    claimed: 57,
    approved: 0,
    status: 'Submitted',
    createdAt: loggedAt(0),
    submittedAt: loggedAt(0),
    settledAt: null,
    note: ''
  },
  {
    id: 'clm-02',
    number: 'CLM-2026-0197',
    invoiceId: 'inv-09',
    payerId: 'pay-02',
    policyId: 'pol-03',
    customerId: 'cus-06',
    claimed: 28,
    approved: 28,
    status: 'Paid',
    createdAt: loggedAt(1),
    submittedAt: loggedAt(1),
    settledAt: loggedAt(1),
    note: 'Settled in weekly batch.'
  },
  {
    id: 'clm-03',
    number: 'CLM-2026-0195',
    invoiceId: 'inv-08',
    payerId: 'pay-03',
    policyId: 'pol-04',
    customerId: 'cus-01',
    claimed: 248,
    approved: 0,
    status: 'In review',
    createdAt: loggedAt(3),
    submittedAt: loggedAt(2),
    settledAt: null,
    note: ''
  },
  {
    id: 'clm-04',
    number: 'CLM-2026-0193',
    invoiceId: 'inv-07',
    payerId: 'pay-01',
    policyId: 'pol-02',
    customerId: 'cus-05',
    claimed: 28,
    approved: 0,
    status: 'Submitted',
    createdAt: loggedAt(4),
    submittedAt: loggedAt(3),
    settledAt: null,
    note: ''
  },
  {
    id: 'clm-05',
    number: 'CLM-2026-0191',
    invoiceId: 'inv-06',
    payerId: 'pay-04',
    policyId: 'pol-05',
    customerId: 'cus-02',
    claimed: 140,
    approved: 0,
    status: 'Draft',
    createdAt: loggedAt(6),
    submittedAt: null,
    settledAt: null,
    note: 'Policy expired — verify before submission.'
  },
  {
    id: 'clm-06',
    number: 'CLM-2026-0188',
    invoiceId: 'inv-04',
    payerId: 'pay-05',
    policyId: 'pol-06',
    customerId: 'cus-03',
    claimed: 239,
    approved: 0,
    status: 'Submitted',
    createdAt: loggedAt(7),
    submittedAt: loggedAt(6),
    settledAt: null,
    note: ''
  },
  {
    id: 'clm-07',
    number: 'CLM-2026-0184',
    invoiceId: 'inv-02',
    payerId: 'pay-01',
    policyId: 'pol-01',
    customerId: 'cus-04',
    claimed: 13,
    approved: 13,
    status: 'Approved',
    createdAt: loggedAt(11),
    submittedAt: loggedAt(10),
    settledAt: null,
    note: ''
  },
  {
    id: 'clm-08',
    number: 'CLM-2026-0180',
    invoiceId: 'inv-01',
    payerId: 'pay-01',
    policyId: 'pol-02',
    customerId: 'cus-05',
    claimed: 10,
    approved: 0,
    status: 'Rejected',
    createdAt: loggedAt(14),
    submittedAt: loggedAt(13),
    settledAt: null,
    note: 'Annual limit exhausted on policy POL-2026-0042 — bill patient instead.'
  }
];

const PAYMENTS: Payment[] = [
  {
    id: 'pmt-01',
    number: 'PMT-2026-0721',
    invoiceId: 'inv-10',
    accountId: null,
    claimId: null,
    appliedTo: [{ invoiceId: 'inv-10', amount: 228 }],
    payerName: 'Meron Tesfaye',
    amount: 228,
    method: 'Cash',
    receivedAt: loggedAt(0),
    receivedBy: 'Yitayew A.',
    note: ''
  },
  {
    id: 'pmt-02',
    number: 'PMT-2026-0720',
    invoiceId: 'inv-09',
    accountId: null,
    claimId: null,
    appliedTo: [{ invoiceId: 'inv-09', amount: 161 }],
    payerName: 'Sofia Alemu',
    amount: 161,
    method: 'Card',
    receivedAt: loggedAt(1),
    receivedBy: 'Yitayew A.',
    note: ''
  },
  {
    id: 'pmt-03',
    number: 'PMT-2026-0719',
    invoiceId: 'inv-07',
    accountId: null,
    claimId: null,
    appliedTo: [{ invoiceId: 'inv-07', amount: 100 }],
    payerName: 'Getachew Bekele',
    amount: 100,
    method: 'Mobile money',
    receivedAt: loggedAt(4),
    receivedBy: 'Yitayew A.',
    note: 'Part payment at counter.'
  },
  {
    id: 'pmt-04',
    number: 'PMT-2026-0717',
    invoiceId: 'inv-03',
    accountId: null,
    claimId: null,
    appliedTo: [{ invoiceId: 'inv-03', amount: 125 }],
    payerName: 'Sofia Alemu',
    amount: 125,
    method: 'Cash',
    receivedAt: loggedAt(9),
    receivedBy: 'Yitayew A.',
    note: ''
  },
  {
    id: 'pmt-05',
    number: 'PMT-2026-0714',
    invoiceId: 'inv-01',
    accountId: null,
    claimId: null,
    appliedTo: [{ invoiceId: 'inv-01', amount: 92 }],
    payerName: 'Getachew Bekele',
    amount: 92,
    method: 'Cash',
    receivedAt: loggedAt(14),
    receivedBy: 'Yitayew A.',
    note: ''
  },
  {
    id: 'pmt-06',
    number: 'PMT-2026-0710',
    invoiceId: null,
    accountId: 'cus-01',
    claimId: null,
    appliedTo: [],
    payerName: 'Addis Trading PLC',
    amount: 20000,
    method: 'Bank transfer',
    receivedAt: loggedAt(4),
    receivedBy: 'Yitayew A.',
    note: 'Monthly statement settlement.'
  },
  {
    id: 'pmt-07',
    number: 'PMT-2026-0708',
    invoiceId: null,
    accountId: 'cus-04',
    claimId: null,
    appliedTo: [],
    payerName: 'Meron Tesfaye',
    amount: 500,
    method: 'Cash',
    receivedAt: loggedAt(12),
    receivedBy: 'Yitayew A.',
    note: ''
  },
  {
    id: 'pmt-08',
    number: 'PMT-2026-0722',
    invoiceId: 'inv-09',
    accountId: null,
    claimId: 'clm-02',
    appliedTo: [{ invoiceId: 'inv-09', amount: 28 }],
    payerName: 'Awash Insurance',
    amount: 28,
    method: 'Insurance settlement',
    receivedAt: loggedAt(1),
    receivedBy: 'Yitayew A.',
    note: 'Claim CLM-2026-0197 settled in weekly batch.'
  }
];

const CHRONIC_MEDS: ChronicMedication[] = [
  {
    id: 'chm-01',
    accountId: 'cus-04',
    medicineId: 'med-06',
    dose: '5 mg once daily',
    refillEveryDays: 30,
    nextRefill: isoDaysFromNow(-2),
    lastRefilledAt: isoDaysFromNow(-32),
    note: 'Hypertension — check blood pressure at refill.'
  },
  {
    id: 'chm-02',
    accountId: 'cus-05',
    medicineId: 'med-05',
    dose: '500 mg twice daily',
    refillEveryDays: 30,
    nextRefill: isoDaysFromNow(3),
    lastRefilledAt: isoDaysFromNow(-27),
    note: 'Diabetes — confirm fasting glucose.'
  },
  {
    id: 'chm-03',
    accountId: 'cus-06',
    medicineId: 'med-10',
    dose: '2 puffs as needed',
    refillEveryDays: 60,
    nextRefill: isoDaysFromNow(24),
    lastRefilledAt: isoDaysFromNow(-36),
    note: ''
  },
  {
    id: 'chm-04',
    accountId: 'cus-04',
    medicineId: 'med-09',
    dose: '20 mg before breakfast',
    refillEveryDays: 30,
    nextRefill: isoDaysFromNow(12),
    lastRefilledAt: isoDaysFromNow(-18),
    note: ''
  },
  {
    id: 'chm-05',
    accountId: 'cus-06',
    medicineId: 'med-08',
    dose: '10 mg once daily',
    refillEveryDays: 30,
    nextRefill: isoDaysFromNow(5),
    lastRefilledAt: isoDaysFromNow(-25),
    note: 'Seasonal allergies.'
  }
];

function pad(value: number, width: number): string {
  return `${value}`.padStart(width, '0');
}

function sum(list: number[]): number {
  return list.reduce((total, value) => total + value, 0);
}

@Injectable({ providedIn: 'root' })
export class BillingStore {
  readonly payers = signal<Payer[]>(PAYERS);
  readonly policies = signal<Policy[]>(POLICIES);
  readonly claims = signal<Claim[]>(CLAIMS);
  readonly invoices = signal<Invoice[]>(INVOICES);
  readonly payments = signal<Payment[]>(PAYMENTS);
  readonly accounts = signal<CustomerAccount[]>(ACCOUNTS);
  readonly chronicMeds = signal<ChronicMedication[]>(CHRONIC_MEDS);
  private readonly settings = inject(SettingsStore);
  private readonly audit = inject(AuditStore);

  readonly vatRate = computed(() => this.settings.finance().vatRate);
  readonly nextInvoiceNumber = computed(() => this.settings.nextInvoiceNumber());
  readonly nextReceiptNumber = computed(() => this.settings.nextReceiptNumber());

  readonly weekInvoices = computed(() =>
    this.invoices().filter(
      (invoice) =>
        !invoice.voidedAt &&
        new Date(invoice.issuedAt).getTime() >= Date.now() - 7 * MS_DAY
    )
  );

  readonly weekBilled = computed(() =>
    sum(this.weekInvoices().map((invoice) => invoice.subtotal))
  );

  readonly weekCollected = computed(() =>
    sum(
      this.payments()
        .filter((payment) => new Date(payment.receivedAt).getTime() >= Date.now() - 7 * MS_DAY)
        .map((payment) => payment.amount)
    )
  );

  readonly customerOutstanding = computed(
    () =>
      sum(
        this.invoices()
          .filter((invoice) => !invoice.onAccount)
          .map((invoice) => this.invoiceBalance(invoice))
      ) + sum(this.accounts().map((account) => account.balance))
  );

  readonly overdueInvoices = computed(() =>
    this.invoices().filter((invoice) => this.invoiceStatus(invoice) === 'Overdue')
  );

  readonly openClaims = computed(() =>
    this.claims().filter(
      (claim) =>
        claim.status === 'Draft' ||
        claim.status === 'Submitted' ||
        claim.status === 'In review'
    )
  );

  readonly unsettledClaims = computed(() =>
    this.claims().filter(
      (claim) => claim.status === 'Approved' || claim.status === 'Partially approved'
    )
  );

  readonly insuranceReceivable = computed(() =>
    sum(
      this.claims()
        .filter((claim) => claim.status !== 'Paid' && claim.status !== 'Rejected')
        .map((claim) => this.claimDue(claim))
    )
  );

  readonly creditExposure = computed(() =>
    sum(this.accounts().map((account) => account.balance))
  );

  readonly accountsNearLimit = computed(() =>
    this.accounts().filter((account) => this.creditState(account) !== 'ok')
  );

  readonly refillsDue = computed(() =>
    this.chronicMeds().filter((med) => daysUntil(med.nextRefill) <= 7)
  );

  constructor(readonly inventory: InventoryStore) {
    this.invoices.update((invoices) =>
      invoices.map((invoice) => ({
        ...invoice,
        stockTaken: invoice.stockTaken ?? this.historicStockPlan(invoice.lines),
        voidedAt: invoice.voidedAt ?? null,
        voidReason: invoice.voidReason ?? ''
      }))
    );
  }

  payerById(id: string | null): Payer | undefined {
    return id ? this.payers().find((payer) => payer.id === id) : undefined;
  }

  accountById(id: string | null): CustomerAccount | undefined {
    return id ? this.accounts().find((account) => account.id === id) : undefined;
  }

  policyById(id: string | null): Policy | undefined {
    return id ? this.policies().find((policy) => policy.id === id) : undefined;
  }

  invoiceById(id: string | null): Invoice | undefined {
    return id ? this.invoices().find((invoice) => invoice.id === id) : undefined;
  }

  claimById(id: string | null): Claim | undefined {
    return id ? this.claims().find((claim) => claim.id === id) : undefined;
  }

  policiesFor(customerId: string): Policy[] {
    return this.policies().filter((policy) => policy.customerId === customerId);
  }

  claimsForInvoice(invoiceId: string): Claim[] {
    return this.claims().filter((claim) => claim.invoiceId === invoiceId);
  }

  paymentsFor(invoiceId: string): Payment[] {
    return this.payments()
      .filter(
        (payment) =>
          payment.invoiceId === invoiceId ||
          payment.appliedTo.some((line) => line.invoiceId === invoiceId)
      )
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  }

  paymentsForAccount(accountId: string): Payment[] {
    return this.payments()
      .filter((payment) => payment.accountId === accountId)
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  }

  invoicesForAccount(accountId: string): Invoice[] {
    return this.invoices().filter(
      (invoice) => invoice.customerId === accountId && invoice.onAccount
    );
  }

  accountOpenInvoiceBalance(accountId: string): number {
    return sum(
      this.invoicesForAccount(accountId).map((invoice) => this.invoiceBalance(invoice))
    );
  }

  chronicFor(accountId: string): ChronicMedication[] {
    return this.chronicMeds()
      .filter((med) => med.accountId === accountId)
      .sort((a, b) => a.nextRefill.localeCompare(b.nextRefill));
  }

  policiesForPayer(payerId: string): Policy[] {
    return this.policies().filter((policy) => policy.payerId === payerId);
  }

  claimsForPayer(payerId: string): Claim[] {
    return this.claims().filter(
      (claim) => claim.payerId === payerId && claim.status !== 'Paid' && claim.status !== 'Rejected'
    );
  }

  invoiceBalance(invoice: Invoice): number {
    if (invoice.voidedAt) return 0;
    return Math.max(invoice.patientDue - invoice.paid, 0);
  }

  taxOn(amount: number): number {
    return this.settings.taxOn(amount);
  }

  grossOf(amount: number): number {
    return this.settings.withTax(amount);
  }

  roundCustomerTotal(amount: number): number {
    return this.settings.roundMoney(amount);
  }

  invoiceStatus(invoice: Invoice): InvoiceStatus {
    if (invoice.voidedAt) return 'Void';
    if (invoice.patientDue === 0) return 'Covered';
    if (this.invoiceBalance(invoice) === 0) return 'Paid';
    if (daysUntil(invoice.dueAt) < 0) return 'Overdue';
    if (invoice.onAccount) return invoice.paid > 0 ? 'Part paid' : 'On account';
    return invoice.paid > 0 ? 'Part paid' : 'Outstanding';
  }

  claimDue(claim: Claim): number {
    return claim.approved > 0 ? claim.approved : claim.claimed;
  }

  policyStatus(policy: Policy): PolicyStatus {
    if (daysUntil(policy.validUntil) < 0) return 'Expired';
    return policy.status;
  }

  policyUsage(policy: Policy): number {
    return policy.annualLimit > 0
      ? Math.min(Math.round((policy.usedAmount / policy.annualLimit) * 100), 100)
      : 0;
  }

  creditState(account: CustomerAccount): CreditState {
    if (account.creditLimit <= 0) return account.balance > 0 ? 'over' : 'ok';
    const used = account.balance / account.creditLimit;
    if (used >= 1) return 'over';
    if (used >= 0.8) return 'near';
    return 'ok';
  }

  availableCredit(account: CustomerAccount): number {
    return Math.max(account.creditLimit - account.balance, 0);
  }

  refillState(med: ChronicMedication): RefillState {
    const days = daysUntil(med.nextRefill);
    if (days <= 0) return 'overdue';
    if (days <= 7) return 'due';
    return 'upcoming';
  }

  refillHint(med: ChronicMedication): string {
    const days = daysUntil(med.nextRefill);
    if (days < 0) return `${Math.abs(days)} days overdue`;
    if (days === 0) return 'Due today';
    if (days === 1) return 'Due tomorrow';
    return `In ${days} days`;
  }

  claimCustomerName(claim: Claim): string {
    return this.invoiceById(claim.invoiceId)?.customerName ?? 'Unknown customer';
  }

  invoiceTone(status: InvoiceStatus): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
    switch (status) {
      case 'Paid':
      case 'Covered':
        return 'success';
      case 'Part paid':
        return 'warning';
      case 'Overdue':
      case 'Void':
        return 'danger';
      case 'On account':
        return 'info';
      default:
        return 'neutral';
    }
  }

  claimTone(status: ClaimStatus): 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'primary' {
    switch (status) {
      case 'Paid':
      case 'Approved':
        return 'success';
      case 'Partially approved':
        return 'warning';
      case 'Rejected':
        return 'danger';
      case 'In review':
        return 'info';
      case 'Submitted':
        return 'primary';
      default:
        return 'neutral';
    }
  }

  policyTone(status: PolicyStatus): 'success' | 'warning' | 'danger' {
    if (status === 'Verified') return 'success';
    return status === 'Pending' ? 'warning' : 'danger';
  }

  creditTone(state: CreditState): 'success' | 'warning' | 'danger' {
    if (state === 'ok') return 'success';
    return state === 'near' ? 'warning' : 'danger';
  }

  refillTone(state: RefillState): 'danger' | 'warning' | 'info' {
    if (state === 'overdue') return 'danger';
    return state === 'due' ? 'warning' : 'info';
  }

  addPayer(draft: PayerDraft): Payer | undefined {
    if (!draft.name.trim() || !draft.contactPerson.trim() || !draft.phone.trim()) {
      return undefined;
    }

    const payer: Payer = {
      id: `pay-${pad(this.payers().length + 1, 2)}`,
      code: `PAY-${pad(this.payers().length + 1, 3)}`,
      name: draft.name.trim(),
      type: draft.type,
      contactPerson: draft.contactPerson.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim(),
      defaultCopay: Math.min(Math.max(Math.round(draft.defaultCopay), 0), 100),
      settlementDays: Math.max(Math.round(draft.settlementDays), 0),
      notes: draft.notes.trim()
    };

    this.payers.update((payers) => [...payers, payer]);
    this.audit.log({
      action: 'Payer added',
      entity: payer.name,
      detail: `${payer.type} payer onboarded at ${payer.defaultCopay}% patient copay, ${payer.settlementDays}-day settlement.`,
      category: 'finance',
      reference: payer.code
    });
    return payer;
  }

  addPolicy(draft: PolicyDraft): Policy | undefined {
    const payer = this.payerById(draft.payerId);
    if (!payer || !this.accountById(draft.customerId) || !draft.plan.trim()) return undefined;
    if (!draft.memberId.trim() || !draft.validUntil) return undefined;

    const policy: Policy = {
      id: `pol-${pad(this.policies().length + 1, 2)}`,
      number: `POL-2026-${pad(40 + this.policies().length + 1, 4)}`,
      payerId: payer.id,
      customerId: draft.customerId,
      memberId: draft.memberId.trim(),
      plan: draft.plan.trim(),
      copay: Math.min(Math.max(Math.round(draft.copay), 0), 100),
      annualLimit: Math.max(Math.round(draft.annualLimit), 0),
      usedAmount: 0,
      validUntil: draft.validUntil,
      status: 'Pending',
      verifiedAt: null,
      note: draft.note.trim()
    };

    this.policies.update((policies) => [policy, ...policies]);
    this.audit.log({
      action: 'Insurance policy added',
      entity: `${payer.name} · ${policy.plan}`,
      detail: `Member ${policy.memberId} registered at ${policy.copay}% copay with a ${this.settings.finance().currency} ${policy.annualLimit.toFixed(2)} annual limit.`,
      category: 'finance',
      reference: policy.number
    });
    return policy;
  }

  verifyPolicy(policyId: string): boolean {
    const policy = this.policyById(policyId);
    if (!policy) return false;

    const renewed = daysUntil(policy.validUntil) < 0;
    const validUntil = renewed ? isoDaysFromNow(365) : policy.validUntil;

    this.policies.update((policies) =>
      policies.map((item) =>
        item.id === policy.id
          ? {
              ...item,
              status: 'Verified',
              verifiedAt: new Date().toISOString(),
              validUntil
            }
          : item
      )
    );
    this.audit.log({
      action: 'Insurance policy verified',
      entity: policy.number,
      detail: `${policy.plan} verified for ${this.payerById(policy.payerId)?.name ?? 'payer'}${
        renewed ? `; expired cover renewed to ${validUntil}` : ''
      }.`,
      category: 'finance',
      reference: policy.number
    });
    return true;
  }

  addAccount(draft: AccountDraft): CustomerAccount | undefined {
    if (!draft.name.trim() || !draft.phone.trim()) return undefined;

    const account: CustomerAccount = {
      id: `cus-${pad(this.accounts().length + 1, 2)}`,
      code: `ACC-${1000 + this.accounts().length + 1}`,
      type: draft.type,
      name: draft.name.trim(),
      contact: draft.contact.trim() || draft.name.trim(),
      phone: draft.phone.trim(),
      creditLimit: Math.max(Math.round(draft.creditLimit), 0),
      balance: 0,
      openingBalance: 0,
      termsDays: Math.max(Math.round(draft.termsDays), 0),
      notes: draft.notes.trim(),
      openedAt: new Date().toISOString()
    };

    this.accounts.update((accounts) => [account, ...accounts]);
    this.audit.log({
      action: 'Customer account opened',
      entity: account.name,
      detail: `${account.type} account with ${this.settings.finance().currency} ${account.creditLimit.toFixed(2)} credit at ${account.termsDays}-day terms.`,
      category: 'finance',
      reference: account.code
    });
    return account;
  }

  sellableQty(medicineId: string): number {
    return this.inventory
      .batchesFor(medicineId)
      .filter((batch) => !batch.quarantined && batch.qty > 0 && daysUntil(batch.expiry) >= 0)
      .reduce((total, batch) => total + batch.qty, 0);
  }

  stockShortages(draft: InvoiceDraft): StockShortage[] {
    const required = this.requiredByMedicine(this.linesFromDraft(draft));
    const shortages: StockShortage[] = [];

    for (const [medicineId, qty] of required) {
      const sellable = this.sellableQty(medicineId);
      if (sellable >= qty) continue;
      const medicine = this.inventory.medicineById(medicineId);
      shortages.push({
        medicineId,
        name: medicine ? `${medicine.brand} ${medicine.strength}` : medicineId,
        required: qty,
        sellable
      });
    }

    return shortages;
  }

  private linesFromDraft(draft: InvoiceDraft): InvoiceLine[] {
    return draft.lines
      .map((line) => {
        const medicine = this.inventory.medicineById(line.medicineId);
        const qty = Math.round(line.qty);
        if (!medicine || qty <= 0) return null;
        return { medicineId: medicine.id, qty, unitPrice: medicine.unitPrice };
      })
      .filter((line): line is InvoiceLine => line !== null);
  }

  private requiredByMedicine(lines: InvoiceLine[]): Map<string, number> {
    const required = new Map<string, number>();
    for (const line of lines) {
      required.set(line.medicineId, (required.get(line.medicineId) ?? 0) + line.qty);
    }
    return required;
  }

  private historicStockPlan(lines: InvoiceLine[]): { batchId: string; qty: number }[] {
    const plan: { batchId: string; qty: number }[] = [];

    for (const [medicineId, qty] of this.requiredByMedicine(lines)) {
      let remaining = qty;
      const batches = this.inventory.batchesFor(medicineId);

      for (const batch of batches) {
        if (remaining <= 0) break;
        const take = Math.min(Math.max(batch.qty, 0), remaining);
        if (take <= 0) continue;
        plan.push({ batchId: batch.id, qty: take });
        remaining -= take;
      }

      if (remaining > 0 && batches.length > 0) {
        plan.push({ batchId: batches[0].id, qty: remaining });
      }
    }

    return plan;
  }

  private planStock(medicineId: string, qty: number): { batchId: string; qty: number }[] {
    const plan: { batchId: string; qty: number }[] = [];
    let remaining = qty;

    for (const batch of this.inventory.batchesFor(medicineId)) {
      if (remaining <= 0) break;
      if (batch.quarantined || daysUntil(batch.expiry) < 0 || batch.qty <= 0) continue;
      const take = Math.min(batch.qty, remaining);
      plan.push({ batchId: batch.id, qty: take });
      remaining -= take;
    }

    return plan;
  }

  addInvoice(draft: InvoiceDraft): Invoice | undefined {
    const customer = this.accountById(draft.customerId);
    const walkIn = draft.walkInName.trim();
    if (!customer && !walkIn) return undefined;

    const lines = this.linesFromDraft(draft);
    if (lines.length === 0) return undefined;

    const subtotal = sum(lines.map((line) => line.qty * line.unitPrice));
    const taxRate = this.settings.finance().vatRate;
    const tax = this.settings.taxOn(subtotal);
    const total = Math.round((subtotal + tax) * 100) / 100;
    const payer = this.payerById(draft.payerId);
    const policy = this.policyById(draft.policyId);
    const policyApplies =
      !!payer &&
      !!policy &&
      policy.payerId === payer.id &&
      (!customer || policy.customerId === customer.id);
    const copay = policyApplies && policy ? policy.copay : payer?.defaultCopay ?? 0;
    const coverage = payer ? Math.round((total * copay) / 100) : 0;
    const patientDue = this.settings.roundMoney(total - coverage);
    const onAccount = !!customer && draft.onAccount;

    if (onAccount && customer) {
      if (customer.creditLimit <= 0) return undefined;
      if (customer.balance + patientDue > customer.creditLimit) return undefined;
    }

    const deductions: { batchId: string; qty: number }[] = [];
    for (const [medicineId, qty] of this.requiredByMedicine(lines)) {
      const plan = this.planStock(medicineId, qty);
      if (sum(plan.map((entry) => entry.qty)) < qty) return undefined;
      deductions.push(...plan);
    }

    const invoice: Invoice = {
      id: `inv-${pad(this.invoices().length + 1, 2)}`,
      number: this.settings.takeInvoiceNumber(),
      customerId: customer?.id ?? null,
      customerName: customer?.name ?? walkIn,
      payerId: payer?.id ?? null,
      policyId: policyApplies && policy ? policy.id : null,
      lines,
      subtotal,
      taxRate,
      tax,
      coverage,
      patientDue,
      paid: 0,
      onAccount,
      issuedAt: new Date().toISOString(),
      dueAt: isoDaysFromNow(customer?.termsDays ?? 0),
      note: draft.note.trim(),
      stockTaken: deductions.map((entry) => ({ ...entry })),
      voidedAt: null,
      voidReason: ''
    };

    for (const deduction of deductions) {
      this.inventory.deductBatch(deduction.batchId, deduction.qty);
    }
    this.invoices.update((invoices) => [invoice, ...invoices]);

    if (onAccount && customer) {
      this.accounts.update((accounts) =>
        accounts.map((account) =>
          account.id === customer.id
            ? { ...account, balance: account.balance + patientDue }
            : account
        )
      );
    }

    if (payer && coverage > 0) {
      const claim: Claim = {
        id: `clm-${pad(this.claims().length + 1, 2)}`,
        number: `CLM-2026-${pad(191 + this.claims().length, 4)}`,
        invoiceId: invoice.id,
        payerId: payer.id,
        policyId: invoice.policyId,
        customerId: customer?.id ?? null,
        claimed: coverage,
        approved: 0,
        status: 'Draft',
        createdAt: new Date().toISOString(),
        submittedAt: null,
        settledAt: null,
        note: policyApplies
          ? ''
          : 'No verified policy on file — coverage uses the payer default copay.'
      };

      this.claims.update((claims) => [claim, ...claims]);
    }

    const currency = this.settings.finance().currency;
    this.audit.log({
      action: 'Invoice issued',
      entity: invoice.number,
      detail: `${invoice.customerName} invoiced ${lines.length} line${
        lines.length === 1 ? '' : 's'
      } for ${currency} ${(subtotal + tax).toFixed(2)}${
        coverage > 0 ? `, ${currency} ${coverage.toFixed(2)} claimed from insurance` : ''
      }${onAccount ? ', charged to the customer account' : ''}.`,
      category: 'finance',
      reference: invoice.number
    });

    return invoice;
  }

  voidInvoice(invoiceId: string, reason = ''): Invoice | undefined {
    const invoice = this.invoiceById(invoiceId);
    if (!invoice || this.voidBlockReason(invoice)) return undefined;

    const outstanding = this.invoiceBalance(invoice);
    for (const entry of invoice.stockTaken ?? []) {
      this.inventory.restockBatch(entry.batchId, entry.qty);
    }

    this.invoices.update((invoices) =>
      invoices.map((item) =>
        item.id === invoice.id
          ? {
              ...item,
              voidedAt: new Date().toISOString(),
              voidReason: reason.trim()
            }
          : item
      )
    );

    const claims = this.claimsForInvoice(invoice.id);
    if (claims.length > 0) {
      const claimIds = new Set(claims.map((claim) => claim.id));
      this.claims.update((list) => list.filter((claim) => !claimIds.has(claim.id)));
    }

    if (invoice.onAccount && invoice.customerId && outstanding > 0) {
      this.accounts.update((accounts) =>
        accounts.map((account) =>
          account.id === invoice.customerId
            ? {
                ...account,
                balance: Math.max(
                  Math.round((account.balance - outstanding) * 100) / 100,
                  0
                )
              }
            : account
        )
      );
    }

    this.audit.log({
      action: 'Invoice voided',
      entity: invoice.number,
      detail: `${invoice.customerName} invoice voided${
        reason.trim() ? ` — ${reason.trim()}` : ''
      }. ${invoice.stockTaken?.length ?? 0} stock allocation${
        (invoice.stockTaken?.length ?? 0) === 1 ? '' : 's'
      } returned, ${claims.length} draft claim${claims.length === 1 ? '' : 's'} cleared.`,
      category: 'finance',
      severity: 'warning',
      reference: invoice.number
    });

    return this.invoiceById(invoice.id);
  }

  voidBlockReason(invoice: Invoice): string | null {
    if (invoice.voidedAt) return 'Invoice is already void.';
    if (invoice.paid > 0 || this.paymentsFor(invoice.id).length > 0) {
      return 'Payments are recorded against this invoice — refund the receipt before voiding.';
    }
    const claim = this.claimsForInvoice(invoice.id).find(
      (item) => item.status !== 'Draft'
    );
    if (claim) {
      return `Claim ${claim.number} is ${claim.status.toLowerCase()} — void after it is rejected.`;
    }
    return null;
  }

  recordInvoicePayment(invoiceId: string, draft: PaymentDraft): Payment | undefined {
    const invoice = this.invoiceById(invoiceId);
    if (!invoice || invoice.onAccount) return undefined;

    const balance = this.invoiceBalance(invoice);
    const amount = Math.round(draft.amount);
    if (amount <= 0 || amount > balance) return undefined;

    const payment: Payment = {
      id: `pmt-${pad(this.payments().length + 1, 2)}`,
      number: this.settings.takeReceiptNumber(),
      invoiceId: invoice.id,
      accountId: null,
      claimId: null,
      appliedTo: [{ invoiceId: invoice.id, amount }],
      payerName: invoice.customerName,
      amount,
      method: draft.method,
      receivedAt: new Date().toISOString(),
      receivedBy: 'Yitayew A.',
      note: draft.note.trim()
    };

    this.payments.update((payments) => [payment, ...payments]);
    this.invoices.update((invoices) =>
      invoices.map((item) =>
        item.id === invoice.id ? { ...item, paid: item.paid + amount } : item
      )
    );
    this.audit.log({
      action: 'Invoice payment received',
      entity: payment.number,
      detail: `${payment.method} of ${this.settings.finance().currency} ${amount.toFixed(
        2
      )} received against ${invoice.number} from ${invoice.customerName}.`,
      category: 'finance',
      reference: payment.number
    });
    return payment;
  }

  recordAccountPayment(accountId: string, draft: PaymentDraft): Payment | undefined {
    const account = this.accountById(accountId);
    if (!account) return undefined;

    const amount = Math.round(draft.amount);
    if (amount <= 0 || amount > account.balance) return undefined;

    const openInvoices = this.invoicesForAccount(account.id)
      .filter((invoice) => this.invoiceBalance(invoice) > 0)
      .sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));

    const appliedTo: PaymentAllocation[] = [];
    let unapplied = amount;
    for (const invoice of openInvoices) {
      if (unapplied <= 0) break;
      const applied =
        Math.round(Math.min(unapplied, this.invoiceBalance(invoice)) * 100) / 100;
      if (applied <= 0) break;
      appliedTo.push({ invoiceId: invoice.id, amount: applied });
      unapplied = Math.round((unapplied - applied) * 100) / 100;
    }

    const payment: Payment = {
      id: `pmt-${pad(this.payments().length + 1, 2)}`,
      number: this.settings.takeReceiptNumber(),
      invoiceId: null,
      accountId: account.id,
      claimId: null,
      appliedTo,
      payerName: account.name,
      amount,
      method: draft.method,
      receivedAt: new Date().toISOString(),
      receivedBy: 'Yitayew A.',
      note: draft.note.trim()
    };

    this.payments.update((payments) => [payment, ...payments]);

    if (appliedTo.length > 0) {
      const allocations = new Map(
        appliedTo.map((line) => [line.invoiceId, line.amount] as const)
      );
      this.invoices.update((invoices) =>
        invoices.map((invoice) =>
          allocations.has(invoice.id)
            ? { ...invoice, paid: invoice.paid + allocations.get(invoice.id)! }
            : invoice
        )
      );
    }

    this.accounts.update((accounts) =>
      accounts.map((item) =>
        item.id === account.id
          ? {
              ...item,
              balance: item.balance - amount,
              openingBalance: item.openingBalance - unapplied
            }
          : item
      )
    );
    this.audit.log({
      action: 'Account payment received',
      entity: payment.number,
      detail: `${payment.method} of ${this.settings.finance().currency} ${amount.toFixed(
        2
      )} received from ${account.name}, applied to ${appliedTo.length} invoice${
        appliedTo.length === 1 ? '' : 's'
      }.`,
      category: 'finance',
      reference: payment.number
    });
    return payment;
  }

  addChronicMedication(accountId: string, draft: ChronicDraft): ChronicMedication | undefined {
    const account = this.accountById(accountId);
    if (!account || !this.inventory.medicineById(draft.medicineId)) return undefined;
    if (!draft.dose.trim() || draft.refillEveryDays < 7 || !draft.nextRefill) return undefined;

    const med: ChronicMedication = {
      id: `chm-${pad(this.chronicMeds().length + 1, 2)}`,
      accountId: account.id,
      medicineId: draft.medicineId,
      dose: draft.dose.trim(),
      refillEveryDays: Math.round(draft.refillEveryDays),
      nextRefill: draft.nextRefill,
      lastRefilledAt: isoDaysFromNow(0),
      note: draft.note.trim()
    };

    this.chronicMeds.update((meds) => [...meds, med]);
    this.audit.log({
      action: 'Chronic medication enrolled',
      entity: account.name,
      detail: `${this.inventory.medicineById(draft.medicineId)?.brand ?? 'Medicine'} — ${
        med.dose
      }, refill every ${med.refillEveryDays} days from ${med.nextRefill}.`,
      category: 'finance',
      reference: med.id.toUpperCase()
    });
    return med;
  }

  markRefilled(medId: string): boolean {
    const med = this.chronicMeds().find((item) => item.id === medId);
    if (!med) return false;

    this.chronicMeds.update((meds) =>
      meds.map((item) =>
        item.id === med.id
          ? {
              ...item,
              lastRefilledAt: isoDaysFromNow(0),
              nextRefill: isoDaysFromNow(item.refillEveryDays)
            }
          : item
      )
    );
    const account = this.accountById(med.accountId);
    this.audit.log({
      action: 'Chronic refill recorded',
      entity: account?.name ?? 'Customer account',
      detail: `${this.inventory.medicineById(med.medicineId)?.brand ?? 'Medicine'} refilled — next refill ${isoDaysFromNow(med.refillEveryDays)}.`,
      category: 'finance',
      reference: med.id.toUpperCase()
    });
    return true;
  }

  submitClaim(claimId: string): boolean {
    const claim = this.claimById(claimId);
    if (!claim || claim.status !== 'Draft') return false;
    this.updateClaim(claim.id, {
      status: 'Submitted',
      submittedAt: new Date().toISOString()
    });
    this.audit.log({
      action: 'Insurance claim submitted',
      entity: claim.number,
      detail: `${this.settings.finance().currency} ${claim.claimed.toFixed(
        2
      )} claim sent to ${this.payerById(claim.payerId)?.name ?? 'payer'}.`,
      category: 'finance',
      reference: claim.number
    });
    return true;
  }

  startClaimReview(claimId: string): boolean {
    const claim = this.claimById(claimId);
    if (!claim || claim.status !== 'Submitted') return false;
    this.updateClaim(claim.id, { status: 'In review' });
    this.audit.log({
      action: 'Insurance claim in review',
      entity: claim.number,
      detail: `${this.payerById(claim.payerId)?.name ?? 'Payer'} started reviewing the ${this.settings.finance().currency} ${claim.claimed.toFixed(2)} claim.`,
      category: 'finance',
      reference: claim.number
    });
    return true;
  }

  approveClaim(claimId: string, amount: number): boolean {
    const claim = this.claimById(claimId);
    if (!claim || (claim.status !== 'Submitted' && claim.status !== 'In review')) return false;

    const approved = Math.min(Math.max(Math.round(amount), 1), claim.claimed);
    const status = approved >= claim.claimed ? 'Approved' : 'Partially approved';
    this.updateClaim(claim.id, {
      approved,
      status
    });
    this.audit.log({
      action: 'Insurance claim approved',
      entity: claim.number,
      detail: `${this.settings.finance().currency} ${approved.toFixed(2)} of ${claim.claimed.toFixed(
        2
      )} approved (${status.toLowerCase()}).`,
      category: 'finance',
      severity: status === 'Approved' ? 'info' : 'warning',
      reference: claim.number
    });
    return true;
  }

  rejectClaim(claimId: string): boolean {
    const claim = this.claimById(claimId);
    if (!claim || (claim.status !== 'Submitted' && claim.status !== 'In review')) return false;
    this.updateClaim(claim.id, { status: 'Rejected' });
    this.audit.log({
      action: 'Insurance claim rejected',
      entity: claim.number,
      detail: `${this.payerById(claim.payerId)?.name ?? 'Payer'} rejected the ${this.settings.finance().currency} ${claim.claimed.toFixed(2)} claim.`,
      category: 'finance',
      severity: 'warning',
      reference: claim.number
    });
    return true;
  }

  settleClaim(claimId: string): boolean {
    const claim = this.claimById(claimId);
    if (!claim || (claim.status !== 'Approved' && claim.status !== 'Partially approved')) {
      return false;
    }

    const payment: Payment = {
      id: `pmt-${pad(this.payments().length + 1, 2)}`,
      number: this.settings.takeReceiptNumber(),
      invoiceId: claim.invoiceId,
      accountId: null,
      claimId: claim.id,
      appliedTo: [{ invoiceId: claim.invoiceId, amount: this.claimDue(claim) }],
      payerName: this.payerById(claim.payerId)?.name ?? 'Insurance payer',
      amount: this.claimDue(claim),
      method: 'Insurance settlement',
      receivedAt: new Date().toISOString(),
      receivedBy: 'Yitayew A.',
      note: `Claim ${claim.number} settlement.`
    };

    this.payments.update((payments) => [payment, ...payments]);
    this.updateClaim(claim.id, {
      status: 'Paid',
      settledAt: payment.receivedAt
    });
    this.audit.log({
      action: 'Insurance claim settled',
      entity: claim.number,
      detail: `${payment.method} of ${this.settings.finance().currency} ${payment.amount.toFixed(
        2
      )} booked as ${payment.number} against ${this.invoiceById(claim.invoiceId)?.number ?? 'the invoice'}.`,
      category: 'finance',
      reference: claim.number
    });
    return true;
  }

  private updateClaim(claimId: string, patch: Partial<Claim>): void {
    this.claims.update((claims) =>
      claims.map((claim) => (claim.id === claimId ? { ...claim, ...patch } : claim))
    );
  }
}
