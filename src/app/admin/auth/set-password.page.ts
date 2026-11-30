import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { PASSWORD_HINT, matchesField, passwordPolicy } from '../../core/util/password-validator';
import { AuthShellComponent } from './auth-shell.component';

/**
 * Choix d'un mot de passe depuis un lien reçu par e-mail :
 * - /admin/reinitialiser?token=… (mot de passe oublié)
 * - /admin/invitation?token=…   (activation d'un compte invité, lien valable 48 h)
 */
@Component({
  selector: 'kp-set-password-page',
  imports: [ReactiveFormsModule, RouterLink, AuthShellComponent],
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
          <input
            id="pwd"
            type="password"
            class="input input--lg"
            formControlName="password"
            autocomplete="new-password"
            aria-describedby="pwd-hint"
            [attr.aria-invalid]="form.controls.password.invalid && form.controls.password.touched"
          />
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
          <input
            id="confirm"
            type="password"
            class="input input--lg"
            formControlName="confirm"
            autocomplete="new-password"
            [attr.aria-invalid]="form.controls.confirm.invalid && form.controls.confirm.touched"
          />
          @if (
            form.controls.confirm.touched && form.controls.confirm.errors?.['mismatch'];
            as msg
          ) {
            <span class="field__error">{{ msg }}</span>
          }
        </div>

        <button
          type="submit"
          class="btn btn--primary btn--xl btn--block"
          [disabled]="submitting() || !token()"
        >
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

  /** Défini dans les données de route. */
  readonly mode = input<'reset' | 'invite'>('reset');
  readonly token = input<string>();

  readonly hint = PASSWORD_HINT;
  readonly title = computed(() =>
    this.mode() === 'invite' ? 'Activer votre compte' : 'Choisir un nouveau mot de passe',
  );
  readonly intro = computed(() =>
    this.mode() === 'invite'
      ? 'Bienvenue dans la console KinPay. Choisissez le mot de passe de votre compte administrateur.'
      : 'Choisissez un nouveau mot de passe. Vos sessions ouvertes seront fermées.',
  );
  readonly action = computed(() =>
    this.mode() === 'invite' ? 'Activer mon compte' : 'Enregistrer',
  );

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
      if (this.mode() === 'invite') {
        await this.api.acceptInvite(this.token()!, password);
      } else {
        await this.api.resetPassword(this.token()!, password);
      }
      await this.router.navigate(['/admin/connexion'], {
        queryParams: { info: this.mode() === 'invite' ? 'compte-active' : 'mot-de-passe-modifie' },
      });
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.submitting.set(false);
    }
  }
}
