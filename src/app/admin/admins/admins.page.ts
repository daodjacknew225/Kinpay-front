import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  ADMIN_STATUSES,
  ADMIN_STATUS_LABELS,
  SUPER_ADMIN_ROLE_KEY,
  formatDate,
  formatTime,
  fullName,
} from '../../domain';
import type { AdminDto, AdminMailResultDto, AdminStatus, RoleDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import {
  adminActivityLabel,
  adminStatusVariant,
  invitationExpired,
  invitationLabel,
} from './admin-display';
import { InviteAdminDialog } from './invite-admin.dialog';
import type { InviteAdminData } from './invite-admin.dialog';
import { ManageAdminDialog } from './manage-admin.dialog';
import type { ManageAdminData, ManageAdminResult } from './manage-admin.dialog';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

const SEARCH_DELAY_MS = 300;

/**
 * /admin/administrateurs — comptes d'accès à la console (pas de maquette dédiée :
 * reprend la présentation du tableau de Comptes.dc.html).
 */
@Component({
  selector: 'kp-admins-page',
  imports: [PageHeaderComponent, BadgeComponent, FormsModule, SpinnerComponent, AvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admins.page.html',
  styleUrl: './admins.page.scss',
})
export class AdminsPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly store = inject(AuthStore);
  private readonly snackbar = inject(SnackbarService);

  readonly statuses = ADMIN_STATUSES;
  readonly statusLabels = ADMIN_STATUS_LABELS;
  readonly statusVariant = adminStatusVariant;
  readonly activity = adminActivityLabel;
  readonly invitation = invitationLabel;
  readonly invitationExpired = invitationExpired;
  readonly formatDate = formatDate;
  readonly formatTime = formatTime;
  readonly fullName = fullName;

  readonly roles = signal<RoleDto[]>([]);
  readonly admins = signal<AdminDto[]>([]);
  readonly loading = signal(true);

  readonly q = signal('');
  readonly roleId = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('role') ?? '');
  readonly status = signal<AdminStatus | ''>('');

  readonly canEdit = computed(() => this.store.can('ADMINS', 'EDIT'));
  readonly canDelete = computed(() => this.store.can('ADMINS', 'DELETE'));
  readonly isSuperAdmin = computed(() => this.store.me()?.role.key === SUPER_ADMIN_ROLE_KEY);
  /** Seul un Super Admin attribue le rôle Super Admin. */
  readonly assignableRoles = computed(() =>
    this.isSuperAdmin() ? this.roles() : this.roles().filter((r) => r.key !== SUPER_ADMIN_ROLE_KEY),
  );
  readonly countLabel = computed(() => {
    const n = this.admins().length;
    return n === 0 ? '' : n === 1 ? '1 administrateur' : `${n} administrateurs`;
  });
  readonly filtered = computed(() => !!(this.q().trim() || this.roleId() || this.status()));

  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  /** Numéro de la dernière requête : une réponse plus ancienne arrivée en retard est ignorée. */
  private requestSeq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
    void this.loadRoles();
    void this.reload();
  }

  private async loadRoles(): Promise<void> {
    try {
      this.roles.set(await this.api.roles());
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    }
  }

  async reload(): Promise<void> {
    const seq = ++this.requestSeq;
    this.loading.set(true);
    try {
      const list = await this.api.admins({
        q: this.q().trim() || undefined,
        roleId: this.roleId() || undefined,
        status: this.status() || undefined,
      });
      if (seq !== this.requestSeq) return;
      this.admins.set(list);
    } catch (err) {
      if (seq === this.requestSeq) this.snackbar.error(toApiError(err).message);
    } finally {
      if (seq === this.requestSeq) this.loading.set(false);
    }
  }

  onSearch(value: string): void {
    this.q.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.reload(), SEARCH_DELAY_MS);
  }

  onFilter(): void {
    clearTimeout(this.searchTimer);
    void this.reload();
  }

  resetFilters(): void {
    this.q.set('');
    this.roleId.set('');
    this.status.set('');
    this.onFilter();
  }

  async invite(): Promise<void> {
    const roles = this.assignableRoles();
    const data: InviteAdminData = {
      roles,
      roleId: roles.find((r) => r.id === this.roleId())?.id ?? roles.find((r) => !r.key)?.id,
    };
    const ref = this.dialog.open<AdminMailResultDto, InviteAdminData>(InviteAdminDialog, {
      data,
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'invite-title',
    });
    const invited = await firstValueFrom(ref.closed);
    if (invited) {
      if (invited.emailSent) this.snackbar.success(`Invitation envoyée à ${invited.email}.`);
      else {
        this.snackbar.alert(
          `Invitation enregistrée, mais l'e-mail n'a pas pu partir vers ${invited.email}. Réessayez dans quelques minutes avec « Gérer » → « Renvoyer l'invitation ».`,
        );
      }
      await this.reload();
    }
  }

  async manage(admin: AdminDto): Promise<void> {
    const data: ManageAdminData = {
      admin,
      roles: this.roles(),
      assignableRoles: this.assignableRoles(),
      meId: this.store.me()?.id ?? null,
      actorIsSuperAdmin: this.isSuperAdmin(),
      canEdit: this.canEdit(),
      canDelete: this.canDelete(),
    };
    const ref = this.dialog.open<ManageAdminResult, ManageAdminData>(ManageAdminDialog, {
      data,
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'manage-admin-title',
    });
    const result = await firstValueFrom(ref.closed);
    if (result) {
      if (typeof result === 'string') this.snackbar.success(result);
      else this.snackbar.alert(result.alert);
      await this.reload();
      // Son propre nom a pu changer : le bas du menu latéral se met à jour.
      if (admin.id === this.store.me()?.id) await this.refreshMe();
    }
  }

  private async refreshMe(): Promise<void> {
    try {
      this.store.setMe(await this.api.me());
    } catch {
      // Sans gravité : le menu sera à jour au prochain chargement.
    }
  }
}
