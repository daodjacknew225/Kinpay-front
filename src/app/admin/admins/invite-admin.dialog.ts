import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { AdminDto, RoleDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';

export interface InviteAdminData {
  /** Rôles proposés (sans Super Admin si l'auteur n'est pas Super Admin). */
  roles: RoleDto[];
  /** Rôle présélectionné (par défaut : le premier de la liste). */
  roleId?: string;
}

/** Fenêtre « Inviter un administrateur » : e-mail avec un mot de passe temporaire valable 48 h (D22). */
@Component({
  selector: 'kp-invite-admin-dialog',
  imports: [ReactiveFormsModule, SpinnerComponent, DialogShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="dialog-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <kp-dialog-shell
        titleId="invite-title"
        title="Inviter un administrateur"
        subtitle="L'invité reçoit par e-mail un mot de passe temporaire, valable 48 heures. Il devra en choisir un nouveau à sa première connexion."
        icon="user-plus"
      >
        @if (error()) {
          <p class="alert alert--error" role="alert">{{ error() }}</p>
        }
        <div class="dialog-row">
          <div class="field">
            <label for="inv-first" class="field__label">Prénom</label>
            <input
              id="inv-first"
              class="input"
              formControlName="firstName"
              autocomplete="off"
              cdkFocusInitial
            />
          </div>
          <div class="field">
            <label for="inv-last" class="field__label">Nom</label>
            <input id="inv-last" class="input" formControlName="lastName" autocomplete="off" />
          </div>
        </div>
        <div class="field">
          <label for="inv-email" class="field__label">Adresse e-mail</label>
          <input
            id="inv-email"
            type="email"
            class="input"
            formControlName="email"
            autocomplete="off"
          />
        </div>
        <div class="field">
          <label for="inv-role" class="field__label">Rôle</label>
          <select id="inv-role" class="select" formControlName="roleId">
            @for (role of data.roles; track role.id) {
              <option [value]="role.id">{{ role.name }}</option>
            }
          </select>
        </div>

        <ng-container ngProjectAs="[dialogFooter]">
          <button type="button" class="btn btn--secondary" (click)="ref.close()">Annuler</button>
          <button
            type="submit"
            class="btn btn--primary"
            [disabled]="submitting()"
            [attr.aria-busy]="submitting() || null"
          >
            @if (submitting()) {
              <kp-spinner />
            }
            {{ submitting() ? 'Envoi…' : "Envoyer l'invitation" }}
          </button>
        </ng-container>
      </kp-dialog-shell>
    </form>
  `,
})
export class InviteAdminDialog {
  readonly ref = inject<DialogRef<AdminDto>>(DialogRef);
  readonly data = inject<InviteAdminData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);

  readonly form = inject(NonNullableFormBuilder).group({
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    roleId: [this.data.roleId ?? this.data.roles[0]?.id ?? '', Validators.required],
  });
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.error.set('Renseignez le prénom, le nom et une adresse e-mail valide.');
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    try {
      const v = this.form.getRawValue();
      this.ref.close(
        await this.api.inviteAdmin({
          firstName: v.firstName.trim(),
          lastName: v.lastName.trim(),
          email: v.email.trim(),
          roleId: v.roleId,
        }),
      );
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.submitting.set(false);
    }
  }
}
