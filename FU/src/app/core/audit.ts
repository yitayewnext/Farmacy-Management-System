import { Injectable, computed, signal } from '@angular/core';

export type AuditCategory =
  | 'controlled'
  | 'pricing'
  | 'write-off'
  | 'access'
  | 'settings'
  | 'staff'
  | 'finance'
  | 'facility';

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  role: string;
  action: string;
  entity: string;
  detail: string;
  category: AuditCategory;
  severity: AuditSeverity;
  reference: string;
}

export interface AuditInput {
  action: string;
  entity: string;
  detail: string;
  category: AuditCategory;
  severity?: AuditSeverity;
  reference?: string;
}

export interface AuditActor {
  name: string;
  role: string;
}

export const AUDIT_STORAGE_KEY = 'ap-audit-log';
export const AUDIT_MAX_ENTRIES = 500;

export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  controlled: 'Controlled',
  pricing: 'Pricing',
  'write-off': 'Write-off',
  access: 'Access',
  settings: 'Settings',
  staff: 'Staff',
  finance: 'Finance',
  facility: 'Facility'
};

// AuthStore registers the signed-in identity once it is created. Keeping the
// provider out of this module avoids a store <-> auth import cycle.
let actorProvider: () => AuditActor = () => ({ name: 'System', role: 'Workspace' });

export function setAuditActorProvider(provider: () => AuditActor): void {
  actorProvider = provider;
}

@Injectable({ providedIn: 'root' })
export class AuditStore {
  private readonly entriesState = signal<AuditEntry[]>(loadEntries());
  private sequence = this.entriesState().length;

  readonly entries = this.entriesState.asReadonly();
  readonly total = computed(() => this.entriesState().length);
  readonly criticalCount = computed(
    () => this.entriesState().filter((entry) => entry.severity === 'critical').length
  );
  readonly lastEntryAt = computed(() => this.entriesState()[0]?.at ?? null);

  log(input: AuditInput): AuditEntry {
    return this.record(input, actorProvider());
  }

  record(input: AuditInput, actor: AuditActor): AuditEntry {
    const entry: AuditEntry = {
      id: `aud-${Date.now().toString(36)}-${(this.sequence++).toString(36)}`,
      at: new Date().toISOString(),
      actor: actor.name,
      role: actor.role,
      action: input.action,
      entity: input.entity,
      detail: input.detail,
      category: input.category,
      severity: input.severity ?? 'info',
      reference: input.reference ?? ''
    };

    this.entriesState.update((entries) =>
      [entry, ...entries].slice(0, AUDIT_MAX_ENTRIES)
    );
    this.persist();
    return entry;
  }

  private persist(): void {
    try {
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(this.entriesState()));
    } catch {
      // Storage can be unavailable (private mode); the log stays in memory.
    }
  }
}

function loadEntries(): AuditEntry[] {
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return seedEntries();
    const parsed = JSON.parse(raw) as unknown;
    if (
      !Array.isArray(parsed) ||
      parsed.some(
        (entry) =>
          typeof entry !== 'object' ||
          entry === null ||
          typeof (entry as AuditEntry).id !== 'string' ||
          typeof (entry as AuditEntry).at !== 'string' ||
          typeof (entry as AuditEntry).action !== 'string'
      )
    ) {
      return seedEntries();
    }
    return parsed as AuditEntry[];
  } catch {
    return seedEntries();
  }
}

function seedEntries(): AuditEntry[] {
  const ago = (hours: number): string =>
    new Date(Date.now() - hours * 3_600_000).toISOString();

  return [
    {
      id: 'aud-seed-01',
      at: ago(2.4),
      actor: 'Dawit Mekonnen',
      role: 'Dispensing Pharmacist / Cashier',
      action: 'Controlled medicine dispensed',
      entity: 'Morphine sulfate 10mg/mL',
      detail: '30 ampoules dispensed on Rx-2026-0068 to Hanna Girma (Schedule II).',
      category: 'controlled',
      severity: 'critical',
      reference: 'DSP-2026-0145'
    },
    {
      id: 'aud-seed-02',
      at: ago(6),
      actor: 'Yitayew A.',
      role: 'Super Admin',
      action: 'Unit price changed',
      entity: 'Amoxicillin 500mg capsule',
      detail: 'Unit price increased from Br 12.00 to Br 12.50.',
      category: 'pricing',
      severity: 'warning',
      reference: 'SKU-AMX-500'
    },
    {
      id: 'aud-seed-03',
      at: ago(25),
      actor: 'Tewodros Kebede',
      role: 'Store Manager',
      action: 'Stock written off',
      entity: 'Ceftriaxone 1g vial',
      detail: '24 units removed — Expired. Batch CRT-2401 past its expiry date.',
      category: 'write-off',
      severity: 'warning',
      reference: 'ADJ-2026-0086'
    },
    {
      id: 'aud-seed-04',
      at: ago(29),
      actor: 'Dawit Mekonnen',
      role: 'Dispensing Pharmacist / Cashier',
      action: 'Controlled return recorded',
      entity: 'Tramadol 50mg capsule',
      detail: '4 units returned by patient and destroyed — cannot be restocked.',
      category: 'controlled',
      severity: 'warning',
      reference: 'DRT-2026-0031'
    },
    {
      id: 'aud-seed-05',
      at: ago(48),
      actor: 'Selamawit Girma',
      role: 'Chief Pharmacist',
      action: 'Role permission granted',
      entity: 'Store Manager',
      detail: "Granted 'Audit stock counts' to the Store Manager role.",
      category: 'staff',
      severity: 'warning',
      reference: 'Role matrix'
    },
    {
      id: 'aud-seed-06',
      at: ago(53),
      actor: 'Yitayew A.',
      role: 'Super Admin',
      action: 'Finance settings updated',
      entity: 'Workspace',
      detail: 'Invoice numbering prefix changed to INV-2026- and next number set to 435.',
      category: 'settings',
      severity: 'info',
      reference: 'ap-org-settings'
    },
    {
      id: 'aud-seed-07',
      at: ago(72),
      actor: 'Dawit Mekonnen',
      role: 'Dispensing Pharmacist / Cashier',
      action: 'Controlled medicine dispensed',
      entity: 'Diazepam 5mg tablet',
      detail: '60 tablets dispensed on Rx-2026-0061 to Abel Tesfaye (Schedule IV).',
      category: 'controlled',
      severity: 'warning',
      reference: 'DSP-2026-0141'
    },
    {
      id: 'aud-seed-08',
      at: ago(96),
      actor: 'Tewodros Kebede',
      role: 'Store Manager',
      action: 'Stock written off',
      entity: 'Insulin glargine 100IU/mL',
      detail: '12 pens removed — Damaged. Cold-chain excursion recorded by the store room.',
      category: 'write-off',
      severity: 'warning',
      reference: 'ADJ-2026-0083'
    },
    {
      id: 'aud-seed-09',
      at: ago(120),
      actor: 'Yitayew A.',
      role: 'Super Admin',
      action: 'Unit price changed',
      entity: 'Insulin glargine 100IU/mL',
      detail: 'Unit price increased from Br 145.00 to Br 152.00.',
      category: 'pricing',
      severity: 'warning',
      reference: 'SKU-INS-100'
    },
    {
      id: 'aud-seed-10',
      at: ago(146),
      actor: 'Dawit Mekonnen',
      role: 'Dispensing Pharmacist / Cashier',
      action: 'Controlled medicine dispensed',
      entity: 'Tramadol 50mg capsule',
      detail: '20 capsules dispensed on Rx-2026-0055 to Meron Hailu (Schedule IV).',
      category: 'controlled',
      severity: 'warning',
      reference: 'DSP-2026-0137'
    },
    {
      id: 'aud-seed-11',
      at: ago(192),
      actor: 'Yitayew A.',
      role: 'Super Admin',
      action: 'Pharmacy profile updated',
      entity: 'FFS',
      detail: 'EFDA licence EFDA/PH/2019/0417 recorded with expiry 31 Mar 2027.',
      category: 'settings',
      severity: 'info',
      reference: 'ap-org-settings'
    },
    {
      id: 'aud-seed-12',
      at: ago(216),
      actor: 'Selamawit Girma',
      role: 'Chief Pharmacist',
      action: 'Role permission revoked',
      entity: 'Store Manager',
      detail: "Revoked 'Approve stock adjustments' from the Store Manager role.",
      category: 'staff',
      severity: 'warning',
      reference: 'Role matrix'
    },
    {
      id: 'aud-seed-13',
      at: ago(264),
      actor: 'Tewodros Kebede',
      role: 'Store Manager',
      action: 'Stock written off',
      entity: 'Morphine sulfate 10mg/mL',
      detail: '6 ampoules removed — Breakage. Controlled destruction witnessed by Dawit Mekonnen.',
      category: 'write-off',
      severity: 'critical',
      reference: 'ADJ-2026-0081'
    },
    {
      id: 'aud-seed-14',
      at: ago(312),
      actor: 'Yitayew A.',
      role: 'Super Admin',
      action: 'Signed in',
      entity: 'Workspace',
      detail: 'Signed in from Bole head office workstation.',
      category: 'access',
      severity: 'info',
      reference: ''
    }
  ];
}
