import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { RoleDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

/** Fenêtre « + Nouveau rôle ». */
@Component({
  selector: 'kp-new-role-dialog',
  imports: [ReactiveFormsModule, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="dialog" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <h2 class="dialog__title" id="new-role-title">Nouveau rôle</h2>
      <p class="dialog__text">
        Le rôle est créé sans permission. Cochez ensuite ses droits dans la matrice.
      </p>
      @if (error()) {
        <p class="alert alert--error" role="alert">{{ error() }}</p>
      }
      <div class="field">
        <label for="role-name" class="field__label">Nom du rôle</label>
        <input id="role-name" class="input" formControlName="name" maxlength="60" cdkFocusInitial />
      </div>
      <div class="field">
        <label for="role-desc" class="field__label">Description (facultatif)</label>
        <input id="role-desc" class="input" formControlName="description" maxlength="200" />
      </div>
      <div class="dialog__actions">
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
          {{ submitting() ? 'Création…' : 'Créer le rôle' }}
        </button>
      </div>
    </form>
  `,
})
export class NewRoleDialog {
  readonly ref = inject<DialogRef<RoleDto>>(DialogRef);
  private readonly api = inject(AdminApi);

  readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
  });
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.error.set('Le nom du rôle doit contenir au moins 2 caractères.');
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    try {
      const { name, description } = this.form.getRawValue();
      this.ref.close(
        await this.api.createRole({
          name: name.trim(),
          description: description.trim() || undefined,
        }),
      );
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.submitting.set(false);
    }
  }
}
