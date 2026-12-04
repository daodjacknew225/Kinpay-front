import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { firstValueFrom } from 'rxjs';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  ADMIN_STATUS_LABELS,
  SUPER_ADMIN_ROLE_KEY,
  formatDate,
  formatDateTime,
  formatTime,
  fullName,
  initials,
} from '../../domain';
import type { AdminDto, RoleDto, UpdateAdminInput } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { adminStatusVariant, invitationExpired, invitationLabel } from './admin-display';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { PhotoDialog } from '../../shared/ui/photo.dialog';
import type { PhotoDialogData } from '../../shared/ui/photo.dialog';
import { SnackbarService } from '../../shared/ui/snackbar.service';

/**
 * Résultat de la fenêtre : message de réussite, ou alerte quand l'action est faite mais que
 * l'e-mail n'a pas pu partir (D37).
 */
export type ManageAdminResult = string | { alert: string };

export interface ManageAdminData {
  admin: AdminDto;
  /** Tous les rôles (pour retrouver celui de l'administrateur). */
  roles: RoleDto[];
  /** Rôles que l'auteur peut attribuer. */
  assignableRoles: RoleDto[];
  meId: string | null;
  actorIsSuperAdmin: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

type ActionKey = 'resend' | 'unlock' | 'reset' | 'disable' | 'enable' | 'cancel';

interface ActionDef {
  key: ActionKey;
  label: string;
  danger?: boolean;
  /** Texte de confirmation : l'action n'est lancée qu'après validation. */
  confirm?: string;
  confirmLabel?: string;
}

/**
 * Fenêtre « Gérer l'administrateur » : informations, modification du prénom, du nom et du rôle,
 * et actions sur le compte. Se ferme avec le message de succès à afficher sur la page.
 */
@Component({
  selector: 'kp-manage-admin-dialog',
  imports: [ReactiveFormsModule, BadgeComponent, SpinnerComponent, DialogShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './manage-admin.dialog.scss',
  template: `
    <kp-dialog-shell
      titleId="manage-admin-title"
      [title]="name"
      [subtitle]="admin.email"
      icon="user"
      [initials]="initials"
      [photoUrl]="admin.photoUrl"
    >
      <div dialogHeaderExtra class="manage__badges">
        <kp-badge [variant]="statusVariant(admin.status)">{{
          statusLabels[admin.status]
        }}</kp-badge>
        @if (admin.lockedUntil) {
          <kp-badge variant="danger">Bloqué jusqu'à {{ formatTime(admin.lockedUntil) }}</kp-badge>
        }
        @if (isSelf) {
          <kp-badge variant="info">Vous</kp-badge>
        }
      </div>

      <dl class="manage__facts">
        <div>
          <dt>Rôle</dt>
          <dd>{{ admin.role.name }}</dd>
        </div>
        <div>
          <dt>Dernière connexion</dt>
          <dd>{{ admin.lastLoginAt ? formatDateTime(admin.lastLoginAt) : 'Jamais' }}</dd>
        </div>
        <div>
          <dt>Ajouté le</dt>
          <dd>{{ formatDate(admin.createdAt) }}</dd>
        </div>
        <div>
          <dt>Photo</dt>
          <dd>
            {{ admin.photoUrl ? 'Oui' : 'Aucune' }}
            @if (canEditPhoto) {
              ·
              <button type="button" class="link-button" (click)="editPhoto()">
                {{ admin.photoUrl ? 'Changer' : 'Ajouter' }}
              </button>
            }
          </dd>
        </div>
        @if (invitation) {
          <div>
            <dt>Invitation</dt>
            <dd [class.manage__expired]="expired">{{ invitation }}</dd>
          </div>
        }
      </dl>

      @if (protectedTarget) {
        <p class="alert alert--info">Seul un Super Admin peut modifier un Super Admin.</p>
      }

      @if (confirming(); as action) {
        <div class="manage__confirm" [class.manage__confirm--danger]="action.danger">
          <h3 class="manage__confirm-title" id="manage-confirm-title" tabindex="-1" #confirmTitle>
            {{ action.label }}
          </h3>
          <p class="manage__confirm-text">{{ action.confirm }}</p>
          <div class="manage__confirm-actions">
            <button
              type="button"
              class="btn btn--secondary"
              [disabled]="busy()"
              (click)="confirming.set(null)"
            >
              Retour
            </button>
            <button
              [attr.aria-busy]="busy() || null"
              type="button"
              class="btn"
              [class.btn--danger]="action.danger"
              [class.btn--primary]="!action.danger"
              [disabled]="busy()"
              (click)="run(action)"
            >
              @if (busy()) {
                <kp-spinner />
              }
              {{ busy() ? 'Patientez…' : action.confirmLabel }}
            </button>
          </div>
        </div>
      } @else {
        @if (editable) {
          <form class="manage__form" [formGroup]="form" (ngSubmit)="save()" novalidate>
            <h3 class="manage__section-title">Identité et rôle</h3>
            <div class="manage__row">
              <div class="field">
                <label for="mng-first" class="field__label">Prénom</label>
                <input
                  id="mng-first"
                  class="input"
                  formControlName="firstName"
                  autocomplete="off"
                />
              </div>
              <div class="field">
                <label for="mng-last" class="field__label">Nom</label>
                <input id="mng-last" class="input" formControlName="lastName" autocomplete="off" />
              </div>
            </div>
            <div class="field">
              <label for="mng-role" class="field__label">Rôle</label>
              <select
                id="mng-role"
                class="select"
                formControlName="roleId"
                [attr.aria-describedby]="isSelf ? 'mng-role-hint' : null"
              >
                @for (role of roleOptions; track role.id) {
                  <option [value]="role.id">{{ role.name }}</option>
                }
              </select>
              @if (isSelf) {
                <span class="field__hint" id="mng-role-hint"
                  >Vous ne pouvez pas modifier votre propre rôle.</span
                >
              }
            </div>
            <div class="manage__form-actions">
              <button
                [attr.aria-busy]="busy() || null"
                type="submit"
                class="btn btn--primary btn--sm"
                [disabled]="!dirty() || busy()"
              >
                @if (busy()) {
                  <kp-spinner />
                }
                {{ busy() ? 'Enregistrement…' : 'Enregistrer' }}
              </button>
            </div>
          </form>
        }

        @if (actions.length > 0) {
          <section class="manage__actions" aria-labelledby="manage-actions-title">
            <h3 class="manage__section-title" id="manage-actions-title">Actions sur le compte</h3>
            <ul>
              @for (action of actions; track action.key) {
                <li>
                  <button
                    type="button"
                    class="btn btn--secondary btn--sm"
                    [class.manage__danger]="action.danger"
                    [disabled]="busy()"
                    [attr.aria-busy]="running() === action.key || null"
                    (click)="start(action)"
                  >
                    @if (running() === action.key) {
                      <kp-spinner />
                    }
                    {{ action.label }}
                  </button>
                </li>
              }
            </ul>
          </section>
        }
      }

      <ng-container ngProjectAs="[dialogFooter]">
        <button type="button" class="btn btn--secondary" (click)="ref.close()">Fermer</button>
      </ng-container>
    </kp-dialog-shell>
  `,
})
export class ManageAdminDialog {
  readonly ref = inject<DialogRef<ManageAdminResult>>(DialogRef);
  private readonly data = inject<ManageAdminData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);
  private readonly injector = inject(Injector);
  private readonly dialog = inject(Dialog);
  private readonly confirmTitle = viewChild<ElementRef<HTMLElement>>('confirmTitle');

  readonly admin = this.data.admin;
  readonly name = fullName(this.admin.firstName, this.admin.lastName);
  readonly initials = initials(this.admin.firstName, this.admin.lastName);
  readonly statusLabels = ADMIN_STATUS_LABELS;
  readonly statusVariant = adminStatusVariant;
  readonly formatDate = formatDate;
  readonly formatDateTime = formatDateTime;
  readonly formatTime = formatTime;
  readonly invitation = invitationLabel(this.admin);
  readonly expired = invitationExpired(this.admin);

  readonly isSelf = this.admin.id === this.data.meId;
  readonly protectedTarget =
    this.data.roles.find((r) => r.id === this.admin.role.id)?.key === SUPER_ADMIN_ROLE_KEY &&
    !this.data.actorIsSuperAdmin;
  readonly editable = this.data.canEdit && !this.protectedTarget;
  /** Sa propre photo, ou celle d'un collègue avec « Administrateurs : modifier » (D35). */
  readonly canEditPhoto = this.isSelf || this.editable;
  /** Le rôle actuel reste toujours dans la liste, même s'il n'est pas attribuable. */
  readonly roleOptions = this.data.assignableRoles.some((r) => r.id === this.admin.role.id)
    ? this.data.assignableRoles
    : [...this.data.roles.filter((r) => r.id === this.admin.role.id), ...this.data.assignableRoles];
  readonly actions = this.buildActions();

  readonly form = inject(NonNullableFormBuilder).group({
    firstName: [this.admin.firstName, Validators.required],
    lastName: [this.admin.lastName, Validators.required],
    roleId: [{ value: this.admin.role.id, disabled: this.isSelf }, Validators.required],
  });
  private readonly formValue = signal(this.form.getRawValue());
  readonly dirty = computed(() => {
    const v = this.formValue();
    return (
      v.firstName.trim() !== this.admin.firstName ||
      v.lastName.trim() !== this.admin.lastName ||
      v.roleId !== this.admin.role.id
    );
  });

  readonly busy = signal(false);
  /** Action immédiate en cours (roue de chargement sur son bouton). */
  readonly running = signal<ActionKey | null>(null);
  readonly confirming = signal<ActionDef | null>(null);

  constructor() {
    this.form.valueChanges.subscribe(() => this.formValue.set(this.form.getRawValue()));
  }

  async save(): Promise<void> {
    const v = this.form.getRawValue();
    if (!v.firstName.trim() || !v.lastName.trim()) {
      this.snackbar.error('Renseignez le prénom et le nom.');
      return;
    }
    const input: UpdateAdminInput = {};
    if (v.firstName.trim() !== this.admin.firstName) input.firstName = v.firstName.trim();
    if (v.lastName.trim() !== this.admin.lastName) input.lastName = v.lastName.trim();
    if (!this.isSelf && v.roleId !== this.admin.role.id) input.roleId = v.roleId;
    await this.execute(async () => {
      const updated = await this.api.updateAdmin(this.admin.id, input);
      return `Les informations de ${fullName(updated.firstName, updated.lastName)} sont enregistrées.`;
    });
  }

  start(action: ActionDef): void {
    if (!action.confirm) {
      void this.run(action);
      return;
    }
    this.confirming.set(action);
    // Le focus suit le passage à l'étape de confirmation (lecteurs d'écran, clavier)
    afterNextRender(() => this.confirmTitle()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  async run(action: ActionDef): Promise<void> {
    const id = this.admin.id;
    const email = this.admin.email;
    this.running.set(action.key);
    await this.execute(async () => {
      switch (action.key) {
        case 'resend':
          return (await this.api.resendInvite(id)).emailSent
            ? `Nouvelle invitation envoyée à ${email}, avec un nouveau mot de passe temporaire.`
            : {
                alert: `L'e-mail d'invitation n'a pas pu partir vers ${email}. Réessayez dans quelques minutes ; l'échec est noté au journal d'audit.`,
              };
        case 'unlock':
          await this.api.unlockAdmin(id);
          return `Le compte de ${this.name} est débloqué.`;
        case 'reset':
          return (await this.api.sendPasswordReset(id)).emailSent
            ? `Lien de réinitialisation envoyé à ${email}.`
            : {
                alert: `Le lien n'a pas pu être envoyé à ${email} (sessions fermées quand même). Réessayez dans quelques minutes ; l'échec est noté au journal d'audit.`,
              };
        case 'disable':
          await this.api.updateAdmin(id, { status: 'DISABLED' });
          return `Le compte de ${this.name} est désactivé.`;
        case 'enable': {
          const updated = await this.api.updateAdmin(id, { status: 'ACTIVE' });
          return updated.status === 'INVITED'
            ? `Le compte de ${this.name} est réactivé. Renvoyez l'invitation pour qu'il puisse être activé.`
            : `Le compte de ${this.name} est réactivé.`;
        }
        case 'cancel':
          await this.api.cancelInvite(id);
          return `L'invitation de ${this.name} est annulée.`;
      }
    });
  }

  private async execute(task: () => Promise<ManageAdminResult>): Promise<void> {
    this.busy.set(true);
    try {
      this.ref.close(await task());
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
      this.confirming.set(null);
    } finally {
      this.busy.set(false);
      this.running.set(null);
    }
  }

  /** Photo de l'administrateur (D35) : fenêtre « Photo », puis cette fenêtre se ferme pour recharger la liste. */
  async editPhoto(): Promise<void> {
    const id = this.admin.id;
    const ref = this.dialog.open<string, PhotoDialogData>(PhotoDialog, {
      data: {
        title: this.isSelf ? 'Ma photo' : `Photo de ${this.name}`,
        name: this.name,
        photoUrl: this.admin.photoUrl,
        upload: (photo) =>
          this.isSelf ? this.api.uploadMyPhoto(photo) : this.api.uploadAdminPhoto(id, photo),
        remove: () => (this.isSelf ? this.api.removeMyPhoto() : this.api.removeAdminPhoto(id)),
      },
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'photo-title',
    });
    const result = await firstValueFrom(ref.closed);
    if (result)
      this.ref.close(`${this.name} : ${result.charAt(0).toLowerCase()}${result.slice(1)}`);
  }

  private buildActions(): ActionDef[] {
    const a = this.admin;
    const list: ActionDef[] = [];
    if (this.editable) {
      if (a.status === 'INVITED') list.push({ key: 'resend', label: "Renvoyer l'invitation" });
      if (a.lockedUntil) list.push({ key: 'unlock', label: 'Débloquer le compte' });
      if (a.status === 'ACTIVE' && !this.isSelf) {
        list.push({
          key: 'reset',
          label: 'Envoyer un lien de réinitialisation',
          confirm: `${this.name} recevra à ${a.email} un lien valable 1 heure pour choisir un nouveau mot de passe. Ses sessions ouvertes seront fermées.`,
          confirmLabel: 'Envoyer le lien',
        });
      }
      if (a.status === 'DISABLED') list.push({ key: 'enable', label: 'Réactiver le compte' });
      else if (!this.isSelf) {
        list.push({
          key: 'disable',
          label: 'Désactiver le compte',
          danger: true,
          confirm: `${this.name} ne pourra plus se connecter et ses sessions ouvertes seront fermées immédiatement. Vous pourrez réactiver le compte plus tard.`,
          confirmLabel: 'Désactiver',
        });
      }
    }
    if (this.data.canDelete && a.canDelete && !this.protectedTarget) {
      list.push({
        key: 'cancel',
        label: "Annuler l'invitation",
        danger: true,
        confirm: `Le mot de passe temporaire envoyé à ${a.email} ne fonctionnera plus et ${this.name} sera retiré de la liste des administrateurs. Cette action est définitive.`,
        confirmLabel: "Annuler l'invitation",
      });
    }
    return list;
  }
}
