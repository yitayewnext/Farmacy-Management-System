import { Component, computed, inject, signal } from '@angular/core';
import { LucideDownload, LucideFileClock, LucideSearch } from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import { downloadCsv } from '../../../core/csv';
import { REPORT_PERIODS } from '../../../core/reports';
import {
  AUDIT_CATEGORY_LABELS,
  AuditCategory,
  AuditEntry,
  AuditSeverity,
  AuditStore
} from '../../../core/audit';
import { formatDate, formatStamp } from '../../../core/inventory';

type AuditPeriod = 'all' | 30 | 90 | 365;
type CategoryFilter = 'all' | AuditCategory;

interface PeriodOption {
  value: AuditPeriod;
  label: string;
}

const CATEGORY_ORDER: AuditCategory[] = [
  'controlled',
  'pricing',
  'write-off',
  'finance',
  'facility',
  'access',
  'settings',
  'staff'
];

@Component({
  selector: 'app-report-audit',
  standalone: true,
  imports: [BadgeComponent, ButtonComponent, DrawerComponent, LucideDownload, LucideFileClock, LucideSearch],
  templateUrl: './audit.html',
  styleUrl: './audit.scss'
})
export class ReportAuditComponent {
  readonly store = inject(AuditStore);

  readonly period = signal<AuditPeriod>('all');
  readonly category = signal<CategoryFilter>('all');
  readonly query = signal('');
  readonly selectedId = signal<string | null>(null);

  readonly periodOptions: PeriodOption[] = [
    { value: 'all', label: 'All' },
    ...REPORT_PERIODS.map((option) => ({
      value: option.days as AuditPeriod,
      label: option.label
    }))
  ];

  readonly categoryOptions = CATEGORY_ORDER.map((value) => ({
    value,
    label: AUDIT_CATEGORY_LABELS[value]
  }));

  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;

  private readonly periodEntries = computed<AuditEntry[]>(() => {
    const period = this.period();
    const cutoff = period === 'all' ? 0 : Date.now() - period * 86_400_000;
    if (!cutoff) return this.store.entries();
    return this.store.entries().filter(
      (entry) => new Date(entry.at).getTime() >= cutoff
    );
  });

  readonly counts = computed<Record<CategoryFilter, number>>(() => {
    const counts: Record<CategoryFilter, number> = {
      all: 0,
      controlled: 0,
      pricing: 0,
      'write-off': 0,
      finance: 0,
      facility: 0,
      access: 0,
      settings: 0,
      staff: 0
    };
    for (const entry of this.periodEntries()) {
      counts.all += 1;
      counts[entry.category] += 1;
    }
    return counts;
  });

  readonly criticalCount = computed(
    () => this.periodEntries().filter((entry) => entry.severity === 'critical').length
  );

  readonly rows = computed<AuditEntry[]>(() => {
    const category = this.category();
    const needle = this.query().trim().toLowerCase();

    return this.periodEntries().filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (!needle) return true;
      return [
        entry.actor,
        entry.role,
        entry.action,
        entry.entity,
        entry.detail,
        entry.reference
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  });

  readonly selected = computed<AuditEntry | undefined>(() =>
    this.rows().find((entry) => entry.id === this.selectedId())
  );

  setPeriod(value: AuditPeriod): void {
    this.period.set(value);
  }

  setCategory(value: CategoryFilter): void {
    this.category.set(value);
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  view(entry: AuditEntry): void {
    this.selectedId.set(entry.id);
  }

  close(): void {
    this.selectedId.set(null);
  }

  timeOf(iso: string): string {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  }

  categoryLabel(category: AuditCategory): string {
    return AUDIT_CATEGORY_LABELS[category];
  }

  severityVariant(severity: AuditSeverity): 'neutral' | 'warning' | 'danger' {
    if (severity === 'critical') return 'danger';
    if (severity === 'warning') return 'warning';
    return 'neutral';
  }

  exportCsv(): void {
    downloadCsv(
      'audit-trail.csv',
      [
        'Timestamp',
        'Actor',
        'Role',
        'Category',
        'Severity',
        'Action',
        'Entity',
        'Reference',
        'Detail'
      ],
      this.rows().map((entry) => [
        entry.at,
        entry.actor,
        entry.role,
        this.categoryLabel(entry.category),
        entry.severity,
        entry.action,
        entry.entity,
        entry.reference,
        entry.detail
      ])
    );
  }
}
