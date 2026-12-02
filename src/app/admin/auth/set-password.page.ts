import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { PASSWORD_HINT, matchesField, passwordPolicy } from '../../core/util/password-validator';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { AuthShellComponent } from './auth-shell.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

/**
 * Choix d'un nouveau mot de passe depuis le lien de réinitialisation reçu par e-mail :
 * /admin/reinitialiser?token=… (mot de passe oublié, ou lien envoyé par un administrateur).
 * Les invités, eux, reçoivent un mot de passe temporaire (D22).
 */
@Component({
  selector: 'kp-set-password-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AuthShellComponent,
    PasswordToggleComponent,
    SpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './auth-form.scss',
  template: `
    <kp-auth-shell>
      <form class="auth-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="auth-form__head">
          <h2 class="auth-form__title">{{ title() }}</h2>
          <p class="auth-form__intro">{{ intro() }}</p>
        </div>

        @if (!token()) {
          <p class="alert alert--error" role="alert">
            Ce lien est incomplet. Ouvrez le lien reçu par e-mail.
          </p>
        }
        @if (error()) {
          <p class="alert alert--error" role="alert">{{ error() }}</p>
        }

        <div class="field">
          <label for="pwd" class="field__label">Nouveau mot de passe</label>
          <div class="password-field">
            <input
              #pwdInput
              id="pwd"
              type="password"
              class="input input--lg"
              formControlName="password"
              autocomplete="new-password"
              aria-describedby="pwd-hint"
              [attr.aria-invalid]="form.controls.password.invalid && form.controls.password.touched"
            />
            <kp-password-toggle [field]="pwdInput" />
          </div>
          <span id="pwd-hint" class="field__hint">{{ hint }}</span>
          @if (
            form.controls.password.touched && form.controls.password.errors?.['password'];
            as msg
          ) {
            <span class="field__error">{{ msg }}</span>
          }
        </div>

        <div class="field">
          <label for="confirm" class="field__label">Confirmer le mot de passe</label>
          <div class="password-field">
            <input
              #confirmInput
              id="confirm"
              type="password"
              class="input input--lg"
              formControlName="confirm"
              autocomplete="new-password"
              [attr.aria-invalid]="form.controls.confirm.invalid && form.controls.confirm.touched"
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
          [disabled]="submitting() || !token()"
        >
          @if (submitting()) {
            <kp-spinner />
          }
          {{ submitting() ? 'Enregistrement…' : action() }}
        </button>
        <div class="auth-form__links">
          <a routerLink="/admin/connexion">← Retour à la connexion</a>
        </div>
      </form>
    </kp-auth-shell>
  `,
})
export class SetPasswordPage {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);

  readonly token = input<string>();

  readonly hint = PASSWORD_HINT;
  readonly title = signal('Choisir un nouveau mot de passe');
  readonly intro = signal(
    'Choisissez un nouveau mot de passe. Vos sessions ouvertes seront fermées.',
  );
  readonly action = signal('Enregistrer');

  readonly form = inject(NonNullableFormBuilder).group({
    password: ['', [Validators.required, passwordPolicy]],
    confirm: ['', [Validators.required, matchesField('password')]],
  });
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    this.form.controls.confirm.updateValueAndValidity();
    if (this.form.invalid || !this.token()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    try {
      const { password } = this.form.getRawValue();
      await this.api.resetPassword(this.token()!, password);
      await this.router.navigate(['/admin/connexion'], {
        queryParams: { info: 'mot-de-passe-modifie' },
      });
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.submitting.set(false);
    }
  }
}
