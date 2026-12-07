import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { normalizePhone } from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { SPACE_PATHS, SpaceStore } from '../../core/space/space.store';
import {
  PIN_HINT,
  activationCode,
  congoPhone,
  matchesPin,
  newPinPolicy,
} from '../../core/util/pin-validator';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { SpaceAuthShellComponent } from './space-auth-shell.component';

/**
 * /espace/activation — première connexion, ou code PIN oublié (D43) : le code d'activation remis
 * en main propre permet de choisir un nouveau code PIN.
 */
@Component({
  selector: 'kp-activation-page',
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
    <kp-space-auth-shell badge="shield-check">
      <form class="auth-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="auth-form__head">
          <h2 class="auth-form__title">Activer mon espace</h2>
          <p class="auth-form__intro">
            Saisissez le code d’activation remis par un agent KinPay Cash ou notre service client,
            puis choisissez votre code PIN.
          </p>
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
          <label for="code" class="field__label">Code d’activation</label>
          <input
            id="code"
            class="input input--lg"
            formControlName="code"
            inputmode="numeric"
            autocomplete="one-time-code"
            placeholder="1234 5678"
            [attr.aria-invalid]="form.controls.code.invalid && form.controls.code.touched"
          />
          @if (form.controls.code.touched && form.controls.code.errors?.['code']; as msg) {
            <span class="field__error">{{ msg }}</span>
          }
        </div>

        <div class="field">
          <label for="pin" class="field__label">Nouveau code PIN</label>
          <div class="password-field">
            <input
              #pinInput
              id="pin"
              type="password"
              inputmode="numeric"
              maxlength="6"
              class="input input--lg"
              formControlName="pin"
              autocomplete="new-password"
              aria-describedby="pin-hint"
              [attr.aria-invalid]="form.controls.pin.invalid && form.controls.pin.touched"
            />
            <kp-password-toggle [field]="pinInput" />
          </div>
          <span id="pin-hint" class="field__hint">{{ hint }}</span>
          @if (form.controls.pin.touched && form.controls.pin.errors?.['pin']; as msg) {
            <span class="field__error">{{ msg }}</span>
          }
        </div>

        <div class="field">
          <label for="confirm" class="field__label">Confirmer le code PIN</label>
          <input
            id="confirm"
            type="password"
            inputmode="numeric"
            maxlength="6"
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
          [attr.aria-busy]="submitting() || null"
          type="submit"
          class="btn btn--primary btn--xl btn--block"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <kp-spinner />
          }
          {{ submitting() ? 'Activation…' : 'Activer et me connecter' }}
        </button>
        <div class="auth-form__links">
          <a routerLink="/espace/connexion">J’ai déjà mon code PIN</a>
        </div>
        <p class="auth-form__note">
          Le code d’activation sert une seule fois et reste valable 7 jours. Ne le communiquez à
          personne.
        </p>
      </form>
    </kp-space-auth-shell>
  `,
})
export class ActivationPage implements OnInit {
  private readonly store = inject(SpaceStore);
  private readonly router = inject(Router);
  private readonly snackbar = inject(SnackbarService);

  /** Numéro pré-rempli (?phone=…), après l'inscription. */
  readonly phone = input<string>();

  readonly hint = PIN_HINT;
  readonly form = inject(NonNullableFormBuilder).group({
    phone: ['', [Validators.required, congoPhone]],
    code: ['', [Validators.required, activationCode]],
    pin: ['', [Validators.required, newPinPolicy]],
    confirm: ['', [Validators.required, matchesPin('pin')]],
  });
  readonly submitting = signal(false);

  ngOnInit(): void {
    const phone = this.phone();
    if (phone) this.form.controls.phone.setValue(phone);
    // La confirmation se revérifie quand le code PIN change
    this.form.controls.pin.valueChanges.subscribe(() =>
      this.form.controls.confirm.updateValueAndValidity({ emitEvent: false }),
    );
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snackbar.error('Vérifiez les champs du formulaire.');
      return;
    }
    this.submitting.set(true);
    try {
      const v = this.form.getRawValue();
      const me = await this.store.activate(
        normalizePhone(v.phone),
        v.code.replace(/[\s-]/g, ''),
        v.pin,
      );
      this.snackbar.success('Votre espace est activé. Bienvenue !');
      await this.router.navigateByUrl(SPACE_PATHS[me.type]);
    } catch (err) {
      const e = toApiError(err);
      this.snackbar.error(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.submitting.set(false);
    }
  }
}
