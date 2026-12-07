import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { formatPhone, normalizePhone } from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { SpaceApiService } from '../../core/space/space-api.service';
import { congoPhone } from '../../core/util/pin-validator';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { SpaceAuthShellComponent } from './space-auth-shell.component';

/**
 * /espace/inscription — un client s'inscrit seul (D43). Le compte reste « à activer » jusqu'à la
 * remise du code d'activation par un agent ou l'administration, après contrôle de la pièce d'identité.
 */
@Component({
  selector: 'kp-signup-page',
  imports: [ReactiveFormsModule, RouterLink, SpaceAuthShellComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../admin/auth/auth-form.scss',
  template: `
    <kp-space-auth-shell [badge]="done() ? 'check' : 'user-plus'">
      @if (done(); as phone) {
        <div class="auth-form">
          <div class="auth-form__head">
            <h2 class="auth-form__title">Votre compte est créé</h2>
            <p class="auth-form__intro">
              Dernière étape : rendez-vous chez un agent KinPay Cash ou à notre agence avec votre
              pièce d’identité. Après contrôle, il vous remettra votre
              <strong>code d’activation</strong> pour le numéro {{ phone }}.
            </p>
          </div>
          <a
            routerLink="/espace/activation"
            [queryParams]="{ phone }"
            class="btn btn--primary btn--xl btn--block"
          >
            J’ai mon code d’activation
          </a>
          <p class="auth-form__note">Le code d’activation est valable 7 jours.</p>
        </div>
      } @else {
        <form class="auth-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="auth-form__head">
            <h2 class="auth-form__title">Créer mon compte client</h2>
            <p class="auth-form__intro">
              Votre espace sera activé avec le code remis par un agent, après contrôle de votre
              pièce d’identité.
            </p>
          </div>

          <div class="field">
            <label for="firstName" class="field__label">Prénom</label>
            <input
              id="firstName"
              class="input input--lg"
              formControlName="firstName"
              autocomplete="given-name"
              [attr.aria-invalid]="
                form.controls.firstName.invalid && form.controls.firstName.touched
              "
            />
          </div>
          <div class="field">
            <label for="lastName" class="field__label">Nom</label>
            <input
              id="lastName"
              class="input input--lg"
              formControlName="lastName"
              autocomplete="family-name"
              [attr.aria-invalid]="form.controls.lastName.invalid && form.controls.lastName.touched"
            />
          </div>
          <div class="field">
            <label for="phone" class="field__label">Numéro de téléphone</label>
            <input
              id="phone"
              type="tel"
              class="input input--lg"
              formControlName="phone"
              autocomplete="tel"
              placeholder="081 234 5678"
              [attr.aria-invalid]="form.controls.phone.invalid && form.controls.phone.touched"
            />
            @if (form.controls.phone.touched && form.controls.phone.errors?.['phone']; as msg) {
              <span class="field__error">{{ msg }}</span>
            }
          </div>
          <div class="field">
            <label for="email" class="field__label">Adresse e-mail (facultatif)</label>
            <input
              id="email"
              type="email"
              class="input input--lg"
              formControlName="email"
              autocomplete="email"
              [attr.aria-invalid]="form.controls.email.invalid && form.controls.email.touched"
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
            {{ submitting() ? 'Création…' : 'Créer mon compte' }}
          </button>
          <div class="auth-form__links">
            <a routerLink="/espace/connexion">J’ai déjà un compte</a>
          </div>
        </form>
      }
    </kp-space-auth-shell>
  `,
})
export class SignupPage {
  private readonly api = inject(SpaceApiService);
  private readonly snackbar = inject(SnackbarService);

  readonly form = inject(NonNullableFormBuilder).group({
    firstName: ['', [Validators.required, Validators.maxLength(100)]],
    lastName: ['', [Validators.required, Validators.maxLength(100)]],
    phone: ['', [Validators.required, congoPhone]],
    email: ['', Validators.email],
  });
  readonly submitting = signal(false);
  /** Numéro inscrit (affiché), une fois le compte créé. */
  readonly done = signal<string | null>(null);

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snackbar.error('Vérifiez les champs du formulaire.');
      return;
    }
    this.submitting.set(true);
    try {
      const v = this.form.getRawValue();
      const phone = normalizePhone(v.phone);
      await this.api.signup({
        firstName: v.firstName.trim(),
        lastName: v.lastName.trim(),
        phone,
        email: v.email.trim() || undefined,
      });
      this.done.set(formatPhone(phone));
    } catch (err) {
      const e = toApiError(err);
      this.snackbar.error(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.submitting.set(false);
    }
  }
}
