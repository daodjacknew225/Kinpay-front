import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  PERMISSION_ACTIONS,
  PERMISSION_ACTION_LABELS,
  SCREENS,
  SCREEN_LABELS,
  SUPER_ADMIN_ROLE_KEY,
  parsePermissionKey,
  permissionKey,
} from '../../domain';
import type { PermissionAction, PermissionKey, RoleDto, Screen } from '../../domain';
import { firstValueFrom } from 'rxjs';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { NewRoleDialog } from './new-role.dialog';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

/** /admin/roles — maquette Roles.dc.html. */
@Component({
  selector: 'kp-roles-page',
  imports: [PageHeaderComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './roles.page.html',
  styleUrl: './roles.page.scss',
})
export class RolesPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly snackbar = inject(SnackbarService);
  protected readonly store = inject(AuthStore);

  readonly screens = SCREENS;
  readonly actions = PERMISSION_ACTIONS;
  readonly screenLabels = SCREEN_LABELS;
  readonly actionLabels = PERMISSION_ACTION_LABELS;

  readonly roles = signal<RoleDto[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly draft = signal<ReadonlySet<PermissionKey>>(new Set());
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly message = signal<{ kind: 'success' | 'error'; text: string } | null>(null);

  readonly selected = computed(() => this.roles().find((r) => r.id === this.selectedId()) ?? null);
  readonly isSuperAdminRole = computed(() => this.selected()?.key === SUPER_ADMIN_ROLE_KEY);
  readonly canEditRoles = computed(() => this.store.can('ROLES', 'EDIT'));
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
      if (id) this.select(id);
    } catch (err) {
      this.message.set({ kind: 'error', text: toApiError(err).message });
    } finally {
      this.loading.set(false);
    }
  }

  select(id: string): void {
    this.selectedId.set(id);
    const role = this.roles().find((r) => r.id === id);
    this.draft.set(new Set(role?.permissions ?? []));
    this.message.set(null);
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
      this.message.set(null);
      this.snackbar.success(`Permissions du rôle « ${updated.name} » enregistrées.`);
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
      this.snackbar.success(
        `Rôle « ${created.name} » créé. Cochez ses permissions puis enregistrez.`,
      );
    }
  }
}
