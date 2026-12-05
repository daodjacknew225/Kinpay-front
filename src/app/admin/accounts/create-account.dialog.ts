import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { formatPhone, normalizePhone } from '../../domain';
import type { AccountType, CreateAccountInput } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { ACCOUNT_SCREENS } from './account-display';

export interface CreateAccountData {
  /** Type du compte créé : celui de l'écran (Comptes clients, Agents ou Marchands). */
  type: AccountType;
}

const PHONE_PATTERN = /^\+243[89]\d{8}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Fenêtre « Créer un client / un agent / un marchand » (type fixé par l'écran d'où elle s'ouvre) :
 * niveau KYC 0, compte actif ;
 * le titulaire choisit son code PIN à sa première connexion à l'application.
 */
@Component({
  selector: 'kp-create-account-dialog',
  imports: [ReactiveFormsModule, DialogShellComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="dialog-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <kp-dialog-shell
        titleId="create-account-title"
        [title]="title"
        subtitle="Le compte démarre au niveau KYC 0. Le titulaire choisira son code PIN à sa première connexion à l'application."
        icon="user-plus"
      >
        @if (type() === 'MERCHANT') {
          <div class="field">
            <label for="ca-business" class="field__label">Raison sociale</label>
            <input
              id="ca-business"
              class="input"
              formControlName="businessName"
              autocomplete="off"
              [attr.aria-invalid]="error('businessName') ? true : null"
              [attr.aria-describedby]="error('businessName') ? 'ca-business-error' : null"
            />
            @if (error('businessName'); as e) {
              <span class="field__error" id="ca-business-error">{{ e }}</span>
            }
          </div>
        }

        <div class="dialog-row">
          <div class="field">
            <label for="ca-first" class="field__label">
              Prénom{{ type() === 'MERCHANT' ? ' du gérant (facultatif)' : '' }}
            </label>
            <input
              id="ca-first"
              class="input"
              formControlName="firstName"
              autocomplete="off"
              [attr.aria-invalid]="error('firstName') ? true : null"
              [attr.aria-describedby]="error('firstName') ? 'ca-first-error' : null"
            />
            @if (error('firstName'); as e) {
              <span class="field__error" id="ca-first-error">{{ e }}</span>
            }
          </div>
          <div class="field">
            <label for="ca-last" class="field__label">
              Nom{{ type() === 'MERCHANT' ? ' du gérant (facultatif)' : '' }}
            </label>
            <input
              id="ca-last"
              class="input"
              formControlName="lastName"
              autocomplete="off"
              [attr.aria-invalid]="error('lastName') ? true : null"
              [attr.aria-describedby]="error('lastName') ? 'ca-last-error' : null"
            />
            @if (error('lastName'); as e) {
              <span class="field__error" id="ca-last-error">{{ e }}</span>
            }
          </div>
        </div>

        <div class="dialog-row">
          <div class="field">
            <label for="ca-phone" class="field__label">Téléphone</label>
            <input
              id="ca-phone"
              type="tel"
              class="input"
              formControlName="phone"
              inputmode="tel"
              autocomplete="off"
              placeholder="+243 81 234 5678"
              [attr.aria-invalid]="error('phone') ? true : null"
              aria-describedby="ca-phone-hint"
            />
            @if (error('phone'); as e) {
              <span class="field__error" id="ca-phone-hint">{{ e }}</span>
            } @else {
              <span class="field__hint" id="ca-phone-hint">{{ phoneHint() }}</span>
            }
          </div>
          <div class="field">
            <label for="ca-email" class="field__label">E-mail (facultatif)</label>
            <input
              id="ca-email"
              type="email"
              class="input"
              formControlName="email"
              autocomplete="off"
              [attr.aria-invalid]="error('email') ? true : null"
              [attr.aria-describedby]="error('email') ? 'ca-email-error' : null"
            />
            @if (error('email'); as e) {
              <span class="field__error" id="ca-email-error">{{ e }}</span>
            }
          </div>
        </div>

        @if (type() !== 'MERCHANT') {
          <div class="field ca__birth">
            <label for="ca-birth" class="field__label">Date de naissance (facultatif)</label>
            <input
              id="ca-birth"
              type="date"
              class="input"
              formControlName="birthDate"
              [max]="today"
              [attr.aria-invalid]="error('birthDate') ? true : null"
              [attr.aria-describedby]="error('birthDate') ? 'ca-birth-error' : null"
            />
            @if (error('birthDate'); as e) {
              <span class="field__error" id="ca-birth-error">{{ e }}</span>
            }
          </div>
        }

        <div class="field">
          <label for="ca-address" class="field__label">Adresse (facultatif)</label>
          <input
            id="ca-address"
            class="input"
            formControlName="address"
            autocomplete="off"
            placeholder="Av. de la Libération, n° 12"
          />
        </div>
        <div class="dialog-row">
          <div class="field">
            <label for="ca-commune" class="field__label">Commune (facultatif)</label>
            <input id="ca-commune" class="input" formControlName="commune" autocomplete="off" />
          </div>
          <div class="field">
            <label for="ca-city" class="field__label">Ville (facultatif)</label>
            <input id="ca-city" class="input" formControlName="city" autocomplete="off" />
          </div>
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
            {{ submitting() ? 'Création…' : 'Créer le compte' }}
          </button>
        </ng-container>
      </kp-dialog-shell>
    </form>
  `,
  styles: `
    .ca__birth {
      max-width: 240px;
    }
  `,
})
export class CreateAccountDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<CreateAccountData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  /** « Créer un client », « Créer un agent », « Créer un marchand » : le type vient de l'écran. */
  readonly title = ACCOUNT_SCREENS[this.data.type].create;
  readonly today = new Date().toISOString().slice(0, 10);

  readonly form = inject(NonNullableFormBuilder).group({
    type: [this.data.type as AccountType],
    businessName: [''],
    firstName: [''],
    lastName: [''],
    phone: [''],
    email: [''],
    birthDate: [''],
    address: [''],
    commune: [''],
    city: ['Kinshasa'],
  });
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  readonly type = computed(() => this.value().type ?? this.data.type);

  readonly submitting = signal(false);
  /** Le formulaire a été soumis : les erreurs s'affichent. */
  readonly submitted = signal(false);
  /** Erreurs renvoyées par l'API, par champ ; effacées à la saisie suivante. */
  readonly serverErrors = signal<Record<string, string>>({});

  readonly phoneHint = computed(() => {
    const raw = this.value().phone ?? '';
    const e164 = normalizePhone(raw);
    return PHONE_PATTERN.test(e164)
      ? `Sera enregistré : ${formatPhone(e164)}`
      : 'Numéro congolais : 081 234 5678 ou +243 81 234 5678.';
  });

  readonly localErrors = computed<Record<string, string>>(() => {
    const v = this.value();
    const out: Record<string, string> = {};
    if (this.type() === 'MERCHANT') {
      if (!v.businessName?.trim()) out['businessName'] = 'La raison sociale est obligatoire.';
    } else {
      if (!v.firstName?.trim()) out['firstName'] = 'Ce champ est obligatoire.';
      if (!v.lastName?.trim()) out['lastName'] = 'Ce champ est obligatoire.';
    }
    if (!v.phone?.trim()) out['phone'] = 'Le numéro de téléphone est obligatoire.';
    else if (!PHONE_PATTERN.test(normalizePhone(v.phone)))
      out['phone'] = 'Numéro invalide : 9 chiffres après +243, commençant par 8 ou 9.';
    if (v.email?.trim() && !EMAIL_PATTERN.test(v.email.trim()))
      out['email'] = 'Adresse e-mail invalide.';
    if (v.birthDate && v.birthDate > this.today) out['birthDate'] = 'Date de naissance invalide.';
    return out;
  });

  constructor() {
    this.form.valueChanges.subscribe(() => {
      if (Object.keys(this.serverErrors()).length) this.serverErrors.set({});
    });
  }

  error(field: string): string | null {
    if (!this.submitted()) return null;
    return this.serverErrors()[field] ?? this.localErrors()[field] ?? null;
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    const firstInvalid = Object.keys(this.localErrors())[0];
    if (firstInvalid) {
      this.snackbar.error('Corrigez les champs signalés en rouge.');
      document.getElementById(this.inputId(firstInvalid))?.focus();
      return;
    }
    const v = this.form.getRawValue();
    const merchant = v.type === 'MERCHANT';
    const input: CreateAccountInput = {
      type: v.type,
      phone: normalizePhone(v.phone),
      firstName: v.firstName.trim() || undefined,
      lastName: v.lastName.trim() || undefined,
      businessName: merchant ? v.businessName.trim() : undefined,
      email: v.email.trim() || undefined,
      birthDate: merchant ? undefined : v.birthDate || undefined,
      address: v.address.trim() || undefined,
      commune: v.commune.trim() || undefined,
      city: v.city.trim() || undefined,
    };
    this.submitting.set(true);
    try {
      const { id } = await this.api.createAccount(input);
      this.ref.close(id);
    } catch (err) {
      const e = toApiError(err);
      this.serverErrors.set(
        e.code === 'PHONE_ALREADY_USED' ? { phone: e.message } : { ...e.fields },
      );
      this.snackbar.error(e.message);
    } finally {
      this.submitting.set(false);
    }
  }

  private inputId(field: string): string {
    const ids: Record<string, string> = {
      businessName: 'ca-business',
      firstName: 'ca-first',
      lastName: 'ca-last',
      phone: 'ca-phone',
      email: 'ca-email',
      birthDate: 'ca-birth',
    };
    return ids[field] ?? '';
  }
}
