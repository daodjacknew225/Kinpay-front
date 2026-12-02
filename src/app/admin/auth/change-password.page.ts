import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { PASSWORD_HINT, matchesField, passwordPolicy } from '../../core/util/password-validator';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { AuthShellComponent } from './auth-shell.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

/** /admin/mot-de-passe — changement de mot de passe (obligatoire à la première connexion du Super Admin initial). */
@Component({
  selector: 'kp-change-password-page',
  imports: [ReactiveFormsModule, AuthShellComponent, PasswordToggleComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './auth-form.scss',
  template: `
    <kp-auth-shell>
      <form class="auth-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="auth-form__head">
          <h2 class="auth-form__title">Changer votre mot de passe</h2>
          <p class="auth-form__intro">
            @if (store.me()?.mustChangePassword) {
              Pour sécuriser votre compte, choisissez un mot de passe personnel avant d'accéder à la
              console.
            } @else {
              Saisissez votre mot de passe actuel puis le nouveau.
            }
          </p>
        </div>

        @if (error()) {
          <p class="alert alert--error" role="alert">{{ error() }}</p>
        }

        <div class="field">
          <label for="current" class="field__label">Mot de passe actuel</label>
          <div class="password-field">
            <input
              #currentInput
              id="current"
              type="password"
              class="input input--lg"
              formControlName="currentPassword"
              autocomplete="current-password"
            />
            <kp-password-toggle [field]="currentInput" />
          </div>
        </div>

        <div class="field">
          <label for="pwd" class="field__label">Nouveau mot de passe</label>
          <div class="password-field">
            <input
              #pwdInput
              id="pwd"
              type="password"
              class="input input--lg"
              formControlName="newPassword"
              autocomplete="new-password"
              aria-describedby="pwd-hint"
              [attr.aria-invalid]="
                form.controls.newPassword.invalid && form.controls.newPassword.touched
              "
            />
            <kp-password-toggle [field]="pwdInput" />
          </div>
          <span id="pwd-hint" class="field__hint">{{ hint }}</span>
          @if (
            form.controls.newPassword.touched && form.controls.newPassword.errors?.['password'];
            as msg
          ) {
            <span class="field__error">{{ msg }}</span>
          }
        </div>

        <div class="field">
          <label for="confirm" class="field__label">Confirmer le nouveau mot de passe</label>
          <div class="password-field">
            <input
              #confirmInput
              id="confirm"
              type="password"
              class="input input--lg"
              formControlName="confirm"
              autocomplete="new-password"
            />
            <kp-password-toggle [field]="confirmInput" />
          </div>
          @if (
            form.controls.confirm.touched && form.controls.confirm.errors?.['mismatch'];
            as msg
          ) {
            <span class="field__error">{{ msg }}</span>
          }
        </div>

        <button
          [attr.aria-busy]="submitting() || null"
          type="submit"
          class="btn btn--primary btn--xl btn--block"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <kp-spinner />
          }
          {{ submitting() ? 'Enregistrement…' : 'Enregistrer le mot de passe' }}
        </button>
        <div class="auth-form__links">
          <button type="button" class="link-button" (click)="logout()">Se déconnecter</button>
        </div>
      </form>
    </kp-auth-shell>
  `,
})
export class ChangePasswordPage {
  protected readonly store = inject(AuthStore);
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);

  readonly hint = PASSWORD_HINT;
  readonly form = inject(NonNullableFormBuilder).group({
    currentPassword: ['', Validators.required],
    newPassword: ['', [Validators.required, passwordPolicy]],
    confirm: ['', [Validators.required, matchesField('newPassword')]],
  });
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    this.form.controls.confirm.updateValueAndValidity();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    try {
      const { currentPassword, newPassword } = this.form.getRawValue();
      const me = await this.api.changePassword(currentPassword, newPassword);
      this.store.setMe(me);
      await this.router.navigateByUrl('/admin');
    } catch (err) {
      const e = toApiError(err);
      this.error.set(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.submitting.set(false);
    }
  }

  logout(): void {
    void this.store.logout();
  }
}
