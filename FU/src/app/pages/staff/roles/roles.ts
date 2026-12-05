import { Component, computed, inject, signal } from '@angular/core';
import { LucideCheck, LucideLockKeyhole } from '@lucide/angular';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import {
  PERMISSION_LABELS,
  Permission,
  RoleDefinition,
  StaffRole,
  StaffStore
} from '../../../core/staff';

@Component({
  selector: 'app-staff-roles',
  standalone: true,
  imports: [BadgeComponent, LucideCheck, LucideLockKeyhole],
  templateUrl: './roles.html',
  styleUrl: './roles.scss'
})
export class StaffRolesComponent {
  readonly store = inject(StaffStore);
  readonly notice = signal<string | null>(null);

  readonly groups = this.store.permissionGroups;
  readonly columns = computed<RoleDefinition[]>(() =>
    [...this.store.roles()].sort((a, b) => a.rank - b.rank)
  );

  members(role: StaffRole): number {
    return this.store.roleMembers(role);
  }

  permissionCount(role: StaffRole): number {
    return this.store.roleByName(role)?.permissions.length ?? 0;
  }

  has(role: StaffRole, permission: Permission): boolean {
    return this.store.roleByName(role)?.permissions.includes(permission) ?? false;
  }

  locked(role: StaffRole): boolean {
    return !this.store.roleByName(role)?.editable;
  }

  label(permission: Permission): string {
    return PERMISSION_LABELS[permission];
  }

  async toggle(role: StaffRole, permission: Permission): Promise<void> {
    const updated = await this.store.togglePermission(role, permission);
    if (!updated) return;
    const granted = updated.permissions.includes(permission);
    this.notice.set(
      `"${PERMISSION_LABELS[permission]}" ${granted ? 'granted to' : 'removed from'} ${role}.`
    );
  }

  dismissNotice(): void {
    this.notice.set(null);
  }
}
