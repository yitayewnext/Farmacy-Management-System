import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  LucideAlertTriangle,
  LucideBadgeCheck,
  LucideCheck,
  LucideRefreshCw,
  LucideSearch
} from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { ButtonComponent } from '../../../shared/components/button/button';
import { DrawerComponent } from '../../../shared/components/drawer/drawer';
import {
  daysUntil,
  expiryHint,
  formatDate,
  formatStamp,
  isoDaysFromNow
} from '../../../core/inventory';
import {
  LicenseState,
  StaffMember,
  StaffStore
} from '../../../core/staff';

type LicenseFilter = 'all' | LicenseState;

const LICENSE_FILTERS: LicenseState[] = ['Valid', 'Expiring', 'Expired'];

@Component({
  selector: 'app-staff-credentials',
  standalone: true,
  imports: [
    RouterLink,
    BadgeComponent,
    ButtonComponent,
    DrawerComponent,
    LucideAlertTriangle,
    LucideBadgeCheck,
    LucideCheck,
    LucideRefreshCw,
    LucideSearch
  ],
  templateUrl: './credentials.html',
  styleUrl: './credentials.scss'
})
export class StaffCredentialsComponent {
  readonly store = inject(StaffStore);

  readonly query = signal('');
  readonly filter = signal<LicenseFilter>('all');
  readonly selectedId = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly licenseFilters = LICENSE_FILTERS;
  readonly formatDate = formatDate;
  readonly formatStamp = formatStamp;
  readonly expiryHint = expiryHint;

  readonly counts = computed<Record<LicenseFilter, number>>(() => {
    const counts: Record<LicenseFilter, number> = {
      all: 0,
      Valid: 0,
      Expiring: 0,
      Expired: 0
    };
    for (const member of this.store.licenses()) {
      counts.all += 1;
      counts[this.store.licenseState(member)] += 1;
    }
    return counts;
  });

  readonly rows = computed<StaffMember[]>(() => {
    const filter = this.filter();
    const query = this.query().trim().toLowerCase();

    return this.store
      .licenses()
      .filter((member) => {
        if (filter !== 'all' && this.store.licenseState(member) !== filter) return false;
        if (!query) return true;
        return [member.name, member.licenseNumber, member.role, member.branch]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort(
        (a, b) => daysUntil(a.licenseExpiresAt) - daysUntil(b.licenseExpiresAt)
      );
  });

  constructor(private readonly route: ActivatedRoute) {
    const staffId = this.route.snapshot.queryParamMap.get('staff');
    if (staffId) {
      const member = this.store.staffById(staffId);
      if (member?.licenseNumber) this.select(member);
    }
  }

  get selectedMember(): StaffMember | undefined {
    return this.store.staffById(this.selectedId());
  }

  setQuery(value: string): void {
    this.query.set(value);
  }

  setFilter(filter: LicenseFilter): void {
    this.filter.set(filter);
  }

  select(member: StaffMember): void {
    this.selectedId.set(member.id);
  }

  view(member: StaffMember): void {
    this.select(member);
  }

  close(): void {
    this.selectedId.set(null);
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  renewalPreview(member: StaffMember): string {
    const remaining = daysUntil(member.licenseExpiresAt);
    return formatDate(isoDaysFromNow(remaining > 0 ? remaining + 365 : 365));
  }

  renew(): void {
    const member = this.selectedMember;
    if (!member) return;
    const updated = this.store.renewLicense(member.id);
    if (!updated) return;
    this.notice.set(
      `${updated.licenseNumber} renewed to ${formatDate(
        updated.licenseExpiresAt
      )} · verified today for ${updated.name}.`
    );
  }
}
