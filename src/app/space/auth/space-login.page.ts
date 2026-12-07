import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { normalizePhone } from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { SPACE_PATHS, SpaceStore } from '../../core/space/space.store';
import { congoPhone } from '../../core/util/pin-validator';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { SpaceAuthShellComponent } from './space-auth-shell.component';

/** /espace/connexion — connexion des clients, agents et marchands (D43). */
@Component({
  selector: 'kp-space-login-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    SpaceAuthShellComponent,
    PasswordToggleComponent,
    SpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../admin/auth/auth-form.scss',
  template: `
    <kp-space-auth-shell>
      <form class="auth-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="auth-form__head">
          <h2 class="auth-form__title">Connexion à mon espace</h2>
          <p class="auth-form__intro">Saisissez votre numéro de téléphone et votre code PIN.</p>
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
          <label for="pin" class="field__label">Code PIN</label>
          <div class="password-field">
            <input
              #pinInput
              id="pin"
              type="password"
              inputmode="numeric"
              maxlength="6"
              class="input input--lg"
              formControlName="pin"
              autocomplete="current-password"
              [attr.aria-invalid]="form.controls.pin.invalid && form.controls.pin.touched"
            />
            <kp-password-toggle [field]="pinInput" />
          </div>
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
          {{ submitting() ? 'Connexion…' : 'Se connecter' }}
        </button>

        <div class="auth-form__links">
          <a routerLink="/espace/activation">Première connexion ou code PIN oublié ?</a>
          <a routerLink="/espace/inscription">Créer un compte client</a>
        </div>
        <p class="auth-form__note">
          Après 5 essais incorrects, la connexion est bloquée 30 minutes. Code PIN oublié : un agent
          KinPay Cash ou notre service client vous remet un nouveau code d’activation.
        </p>
      </form>
    </kp-space-auth-shell>
  `,
})
export class SpaceLoginPage {
  private readonly store = inject(SpaceStore);
  private readonly router = inject(Router);
  private readonly snackbar = inject(SnackbarService);

  /** URL demandée avant la redirection vers la connexion (paramètre ?redirect=). */
  readonly redirect = input<string>();

  readonly form = inject(NonNullableFormBuilder).group({
    phone: ['', [Validators.required, congoPhone]],
    pin: ['', Validators.required],
  });
  readonly submitting = signal(false);

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snackbar.error('Saisissez votre numéro de téléphone et votre code PIN.');
      return;
    }
    this.submitting.set(true);
    try {
      const { phone, pin } = this.form.getRawValue();
      const me = await this.store.login(normalizePhone(phone), pin);
      const home = SPACE_PATHS[me.type];
      const redirect = this.redirect();
      await this.router.navigateByUrl(redirect?.startsWith(home) ? redirect : home);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
      this.form.controls.pin.reset();
    } finally {
      this.submitting.set(false);
    }
  }
}
