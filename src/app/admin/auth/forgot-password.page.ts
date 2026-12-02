import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthShellComponent } from './auth-shell.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

/** /admin/mot-de-passe-oublie — envoie un lien de réinitialisation (réponse identique que l'adresse existe ou non). */
@Component({
  selector: 'kp-forgot-password-page',
  imports: [ReactiveFormsModule, RouterLink, AuthShellComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './auth-form.scss',
  template: `
    <kp-auth-shell>
      <form class="auth-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="auth-form__head">
          <h2 class="auth-form__title">Mot de passe oublié</h2>
          <p class="auth-form__intro">
            Indiquez l'adresse e-mail de votre compte administrateur. Vous recevrez un lien pour
            choisir un nouveau mot de passe.
          </p>
        </div>

        @if (sent()) {
          <p class="alert alert--success" role="status">{{ sent() }}</p>
        }
        @if (error()) {
          <p class="alert alert--error" role="alert">{{ error() }}</p>
        }

        <div class="field">
          <label for="email" class="field__label">Adresse e-mail</label>
          <input
            id="email"
            type="email"
            class="input input--lg"
            formControlName="email"
            autocomplete="username"
          />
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
          {{ submitting() ? 'Envoi…' : 'Envoyer le lien' }}
        </button>
        <div class="auth-form__links">
          <a routerLink="/admin/connexion">← Retour à la connexion</a>
        </div>
      </form>
    </kp-auth-shell>
  `,
})
export class ForgotPasswordPage {
  private readonly api = inject(AdminApi);

  readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
  });
  readonly submitting = signal(false);
  readonly sent = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.error.set('Saisissez une adresse e-mail valide.');
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    try {
      const res = await this.api.forgotPassword(this.form.getRawValue().email.trim());
      this.sent.set(res.message);
      this.form.reset();
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.submitting.set(false);
    }
  }
}
