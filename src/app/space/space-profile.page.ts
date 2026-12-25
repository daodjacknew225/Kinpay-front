import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ACCOUNT_TYPE_LABELS, formatDate, formatPhone } from '../domain';
import { toApiError } from '../core/api/api-error';
import { SpaceStore } from '../core/space/space.store';
import { SpaceApiService } from '../core/space/space-api.service';
import { PIN_HINT, matchesPin, newPinPolicy } from '../core/util/pin-validator';
import { AvatarComponent } from '../shared/ui/avatar.component';
import { PageHeaderComponent } from '../shared/ui/page-header.component';
import { PasswordToggleComponent } from '../shared/ui/password-toggle.component';
import { SnackbarService } from '../shared/ui/snackbar.service';
import { SpinnerComponent } from '../shared/ui/spinner.component';

/** Profil du titulaire (D43) : ses informations, en lecture seule, et le changement du code PIN. */
@Component({
  selector: 'kp-space-profile-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AvatarComponent,
    PageHeaderComponent,
    PasswordToggleComponent,
    SpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header icon="user" title="Mon profil" subtitle="Vos informations et votre code PIN." />

    <div class="page-body">
      <div class="page-split">
        @if (me(); as m) {
          <section class="card">
            <div class="card__head">
              <h2 class="card__title">Mes informations</h2>
            </div>
            <div class="sp-photo">
              <kp-avatar
                [src]="m.photoUrl"
                [name]="m.displayName"
                [size]="72"
                [logo]="m.type === 'MERCHANT'"
              />
            </div>
            <dl class="sp-kv">
              <div>
                <dt>{{ m.type === 'MERCHANT' ? 'Commerce' : 'Nom' }}</dt>
                <dd>{{ m.displayName }}</dd>
              </div>
              <div>
                <dt>Téléphone</dt>
                <dd>{{ phone() }}</dd>
              </div>
              <div>
                <dt>E-mail</dt>
                <dd>{{ m.email ?? '—' }}</dd>
              </div>
              <div>
                <dt>Type de compte</dt>
                <dd>{{ typeLabel() }}</dd>
              </div>
              <div>
                <dt>Niveau de vérification</dt>
                <dd>
                  Niveau {{ m.kycLevel }}
                  <a class="sp-link" [routerLink]="home() + '/identite'" data-kyc-link>{{
                    m.kycLevel < 2 ? 'Vérifier mon identité' : 'Voir ma vérification'
                  }}</a>
                </dd>
              </div>
              <div>
                <dt>Inscrit le</dt>
                <dd>{{ since() }}</dd>
              </div>
            </dl>
            <p class="sp-note">
              Pour modifier ces informations, adressez-vous à un agent KinPay Cash ou à notre
              service client.
            </p>
          </section>
        }

        <section class="card">
          <div class="card__head">
            <h2 class="card__title">Changer mon code PIN</h2>
          </div>
          <form class="sp-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="field">
              <label for="currentPin" class="field__label">Code PIN actuel</label>
              <div class="password-field">
                <input
                  #current
                  id="currentPin"
                  type="password"
                  inputmode="numeric"
                  maxlength="6"
                  class="input"
                  formControlName="currentPin"
                  autocomplete="current-password"
                  [attr.aria-invalid]="
                    form.controls.currentPin.invalid && form.controls.currentPin.touched
                  "
                />
                <kp-password-toggle [field]="current" />
              </div>
            </div>
            <div class="field">
              <label for="newPin" class="field__label">Nouveau code PIN</label>
              <input
                id="newPin"
                type="password"
                inputmode="numeric"
                maxlength="6"
                class="input"
                formControlName="newPin"
                autocomplete="new-password"
                aria-describedby="new-pin-hint"
                [attr.aria-invalid]="form.controls.newPin.invalid && form.controls.newPin.touched"
              />
              <span id="new-pin-hint" class="field__hint">{{ hint }}</span>
              @if (form.controls.newPin.touched && form.controls.newPin.errors?.['pin']; as msg) {
                <span class="field__error">{{ msg }}</span>
              }
            </div>
            <div class="field">
              <label for="confirmPin" class="field__label">Confirmer le nouveau code PIN</label>
              <input
                id="confirmPin"
                type="password"
                inputmode="numeric"
                maxlength="6"
                class="input"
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
            <div>
              <button
                type="submit"
                class="btn btn--primary"
                [disabled]="saving()"
                [attr.aria-busy]="saving() || null"
              >
                @if (saving()) {
                  <kp-spinner />
                }
                Changer le code PIN
              </button>
            </div>
            <p class="sp-note">Vos autres sessions ouvertes seront fermées.</p>
          </form>
        </section>
      </div>
    </div>
  `,
  styles: `
    .sp-photo {
      display: flex;
      margin-bottom: 16px;
    }
    .sp-kv {
      margin: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 16px;
    }
    .sp-kv dt {
      font-size: 12.5px;
      color: var(--text-muted);
    }
    .sp-kv dd {
      margin: 2px 0 0;
      font-weight: 600;
    }
    .sp-link {
      margin-left: 8px;
      font-weight: 600;
      color: var(--primary);
    }
    .sp-note {
      margin-top: 16px;
      font-size: 12.5px;
      color: var(--text-muted);
    }
    .sp-form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .sp-form .sp-note {
      margin-top: 0;
    }
  `,
})
export class SpaceProfilePage implements OnInit {
  private readonly store = inject(SpaceStore);
  private readonly api = inject(SpaceApiService);
  private readonly snackbar = inject(SnackbarService);

  readonly me = this.store.me;
  readonly home = this.store.home;
  readonly phone = computed(() => {
    const me = this.me();
    return me ? formatPhone(me.phone) : '';
  });
  readonly typeLabel = computed(() => {
    const me = this.me();
    return me ? ACCOUNT_TYPE_LABELS[me.type] : '';
  });
  readonly since = computed(() => {
    const me = this.me();
    return me ? formatDate(me.createdAt) : '';
  });

  readonly hint = PIN_HINT;
  readonly form = inject(NonNullableFormBuilder).group({
    currentPin: ['', Validators.required],
    newPin: ['', [Validators.required, newPinPolicy]],
    confirm: ['', [Validators.required, matchesPin('newPin')]],
  });
  readonly saving = signal(false);

  ngOnInit(): void {
    this.form.controls.newPin.valueChanges.subscribe(() =>
      this.form.controls.confirm.updateValueAndValidity({ emitEvent: false }),
    );
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snackbar.error('Vérifiez les champs du formulaire.');
      return;
    }
    this.saving.set(true);
    try {
      const { currentPin, newPin } = this.form.getRawValue();
      await this.api.changePin({ currentPin, newPin });
      this.form.reset();
      this.snackbar.success('Votre code PIN a été changé.');
    } catch (err) {
      const e = toApiError(err);
      this.snackbar.error(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.saving.set(false);
    }
  }
}
