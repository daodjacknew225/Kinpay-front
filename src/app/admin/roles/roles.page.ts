import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  ADMIN_STATUS_LABELS,
  PERMISSION_ACTIONS,
  PERMISSION_ACTION_LABELS,
  SCREENS,
  SCREEN_LABELS,
  SUPER_ADMIN_ROLE_KEY,
  formatRelative,
  parsePermissionKey,
  permissionKey,
} from '../../domain';
import type {
  AdminDto,
  AdminStatus,
  PermissionAction,
  PermissionKey,
  RoleDto,
  Screen,
} from '../../domain';
import { firstValueFrom } from 'rxjs';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { BadgeComponent } from '../../shared/ui/badge.component';
import type { BadgeVariant } from '../../shared/ui/badge.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { InviteAdminDialog } from './invite-admin.dialog';
import type { InviteAdminData } from './invite-admin.dialog';
import { NewRoleDialog } from './new-role.dialog';

/** /admin/roles — maquette Roles.dc.html. */
@Component({
  selector: 'kp-roles-page',
  imports: [PageHeaderComponent, BadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './roles.page.html',
  styleUrl: './roles.page.scss',
})
export class RolesPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  protected readonly store = inject(AuthStore);

  readonly screens = SCREENS;
  readonly actions = PERMISSION_ACTIONS;
  readonly screenLabels = SCREEN_LABELS;
  readonly actionLabels = PERMISSION_ACTION_LABELS;
  readonly statusLabels = ADMIN_STATUS_LABELS;

  readonly roles = signal<RoleDto[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly draft = signal<ReadonlySet<PermissionKey>>(new Set());
  readonly admins = signal<AdminDto[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly message = signal<{ kind: 'success' | 'error'; text: string } | null>(null);

  readonly selected = computed(() => this.roles().find((r) => r.id === this.selectedId()) ?? null);
  readonly isSuperAdminRole = computed(() => this.selected()?.key === SUPER_ADMIN_ROLE_KEY);
  readonly canEditRoles = computed(() => this.store.can('ROLES', 'EDIT'));
  readonly canEditAdmins = computed(() => this.store.can('ADMINS', 'EDIT'));
  readonly matrixLocked = computed(() => this.isSuperAdminRole() || !this.canEditRoles());
  readonly dirty = computed(() => {
    const role = this.selected();
    if (!role) return false;
    const current = this.draft();
    return (
      role.permissions.length !== current.size || role.permissions.some((k) => !current.has(k))
    );
  });

  constructor() {
    void this.load();
  }

  async load(selectId?: string): Promise<void> {
    this.loading.set(true);
    try {
      const roles = await this.api.roles();
      this.roles.set(roles);
      const id = selectId ?? this.selectedId() ?? roles[0]?.id ?? null;
      if (id) await this.select(id);
    } catch (err) {
      this.message.set({ kind: 'error', text: toApiError(err).message });
    } finally {
      this.loading.set(false);
    }
  }

  async select(id: string): Promise<void> {
    this.selectedId.set(id);
    const role = this.roles().find((r) => r.id === id);
    this.draft.set(new Set(role?.permissions ?? []));
    this.message.set(null);
    try {
      this.admins.set(this.store.can('ADMINS') ? await this.api.admins(id) : []);
    } catch (err) {
      this.message.set({ kind: 'error', text: toApiError(err).message });
    }
  }

  isChecked(screen: Screen, action: PermissionAction): boolean {
    return this.isSuperAdminRole() || this.draft().has(permissionKey(screen, action));
  }

  toggle(screen: Screen, action: PermissionAction, checked: boolean): void {
    const next = new Set(this.draft());
    const key = permissionKey(screen, action);
    if (checked) next.add(key);
    else next.delete(key);
    this.draft.set(next);
    this.message.set(null);
  }

  async save(): Promise<void> {
    const role = this.selected();
    if (!role || this.matrixLocked()) return;
    this.saving.set(true);
    try {
      const updated = await this.api.updateRolePermissions(
        role.id,
        [...this.draft()].map(parsePermissionKey),
      );
      this.roles.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
      this.draft.set(new Set(updated.permissions));
      this.message.set({
        kind: 'success',
        text: `Permissions du rôle « ${updated.name} » enregistrées.`,
      });
    } catch (err) {
      this.message.set({ kind: 'error', text: toApiError(err).message });
    } finally {
      this.saving.set(false);
    }
  }

  async newRole(): Promise<void> {
    const ref = this.dialog.open<RoleDto>(NewRoleDialog, {
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'new-role-title',
    });
    const created = await firstValueFrom(ref.closed);
    if (created) {
      await this.load(created.id);
      this.message.set({
        kind: 'success',
        text: `Rôle « ${created.name} » créé. Cochez ses permissions puis enregistrez.`,
      });
    }
  }

  async invite(): Promise<void> {
    const role = this.selected();
    if (!role) return;
    const data: InviteAdminData = { roles: this.roles(), roleId: role.id };
    const ref = this.dialog.open<AdminDto, InviteAdminData>(InviteAdminDialog, {
      data,
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'invite-title',
    });
    const invited = await firstValueFrom(ref.closed);
    if (invited) {
      await this.load(invited.role.id);
      this.message.set({ kind: 'success', text: `Invitation envoyée à ${invited.email}.` });
    }
  }

  async setStatus(admin: AdminDto, status: 'ACTIVE' | 'DISABLED'): Promise<void> {
    try {
      await this.api.updateAdmin(admin.id, { status });
      await this.load();
      this.message.set({
        kind: 'success',
        text:
          status === 'DISABLED'
            ? `${admin.shortName} est désactivé.`
            : `${admin.shortName} est réactivé.`,
      });
    } catch (err) {
      this.message.set({ kind: 'error', text: toApiError(err).message });
    }
  }

  statusVariant(status: AdminStatus): BadgeVariant {
    return status === 'ACTIVE' ? 'success' : status === 'INVITED' ? 'warning' : 'neutral';
  }

  activity(admin: AdminDto): string {
    if (admin.status === 'INVITED') return capitalize(formatRelative(admin.createdAt));
    if (admin.status === 'DISABLED') return '—';
    return admin.lastActiveAt ? `Actif ${formatRelative(admin.lastActiveAt)}` : 'Jamais connecté';
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase('fr') + text.slice(1);
}
