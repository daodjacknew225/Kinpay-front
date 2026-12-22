import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { CARD_ACCOUNT_PURPOSES, CARD_EMPLOYMENT_STATUSES, PIN_LENGTH } from '../../domain';
import type { CardQuoteDto, SpaceCardsDto, VirtualCardDto } from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { SpaceApiService } from '../../core/space/space-api.service';
import { IconComponent } from '../../shared/ui/icon.component';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { newOperationKey } from '../../admin/transactions/transactions-display';
import { spaceMoney } from '../space-display';

export interface CardRequestData {
  view: SpaceCardsDto;
}

const options = (o: Record<string, string>) =>
  Object.entries(o).map(([value, label]) => ({ value, label }));

/** Champs du titulaire : obligatoires sauf le code postal (date de naissance : si elle manque). */
const REQUIRED_LABELS = {
  email: 'Adresse e-mail',
  birthDate: 'Date de naissance',
  placeOfBirth: 'Lieu de naissance',
  occupation: 'Profession',
  employmentStatus: 'Situation professionnelle',
  accountPurpose: 'Usage prévu',
  line1: 'Adresse',
  city: 'Ville',
  state: 'Province',
} as const;
type RequiredField = keyof typeof REQUIRED_LABELS;
const FIELD_IDS: Record<RequiredField, string> = {
  email: 'cr-email',
  birthDate: 'cr-birthdate',
  placeOfBirth: 'cr-birth',
  occupation: 'cr-occupation',
  employmentStatus: 'cr-employment',
  accountPurpose: 'cr-purpose',
  line1: 'cr-line1',
  city: 'cr-city',
  state: 'cr-state',
};

/**
 * Activation d'une carte virtuelle (D51), dans un panneau à droite : 1) informations demandées par
 * l'émetteur pour vérifier l'identité (préremplies) ; 2) frais d'activation seuls, payés en dollars
 * ou en francs au cours KinPay, affichés puis confirmés par le code PIN. La carte est créée vide :
 * le client la charge ensuite avec « Recharger ».
 */
@Component({
  selector: 'kp-card-request-drawer',
  imports: [ReactiveFormsModule, IconComponent, PasswordToggleComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="dr__head">
      <span class="dr__icon" aria-hidden="true"><kp-icon name="card" [size]="24" /></span>
      <div class="dr__titles">
        <h2 class="dr__title" id="card-request-title">Activer ma carte virtuelle</h2>
        <span class="dr__step">Étape {{ step() === 'info' ? 1 : 2 }} sur 2</span>
      </div>
      <button type="button" class="dr__close" aria-label="Fermer le panneau" (click)="ref.close()">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </header>

    <form class="dr__body" [formGroup]="form" (ngSubmit)="next()" novalidate>
      @if (step() === 'info') {
        @if (v.holder?.status === 'REJECTED') {
          <p class="alert alert--error" role="alert" data-rejected>
            Votre identité a été refusée par l’émetteur :
            {{ v.holder?.rejectionReason ?? 'motif non précisé' }}. Vérifiez vos informations.
          </p>
        }
        <p class="dr__intro">
          L’émetteur de la carte vérifie votre identité. Vos nom{{
            v.birthDateRequired ? '' : ', date de naissance'
          }}
          et pièce d’identité sont repris de votre compte vérifié ; complétez les informations
          suivantes. Les champs marqués <span class="field__req">*</span> sont obligatoires.
        </p>
        <div class="field">
          <label for="cr-email" class="field__label"
            >Adresse e-mail <span class="field__req" aria-hidden="true">*</span></label
          >
          <input
            id="cr-email"
            required
            [attr.aria-invalid]="bad('email')"
            class="input"
            type="email"
            autocomplete="email"
            formControlName="email"
          />
          <span class="field__hint">Les messages de l’émetteur de la carte y seront envoyés.</span>
        </div>
        <div class="dr__grid">
          @if (v.birthDateRequired) {
            <div class="field">
              <label for="cr-birthdate" class="field__label"
                >Date de naissance <span class="field__req" aria-hidden="true">*</span></label
              >
              <input
                id="cr-birthdate"
                required
                [attr.aria-invalid]="bad('birthDate')"
                class="input"
                type="date"
                autocomplete="bday"
                [max]="today"
                formControlName="birthDate"
              />
            </div>
          }
          <div class="field">
            <label for="cr-birth" class="field__label"
              >Lieu de naissance <span class="field__req" aria-hidden="true">*</span></label
            >
            <input
              id="cr-birth"
              required
              [attr.aria-invalid]="bad('placeOfBirth')"
              class="input"
              formControlName="placeOfBirth"
            />
          </div>
          <div class="field">
            <label for="cr-occupation" class="field__label"
              >Profession <span class="field__req" aria-hidden="true">*</span></label
            >
            <input
              id="cr-occupation"
              required
              [attr.aria-invalid]="bad('occupation')"
              class="input"
              formControlName="occupation"
            />
          </div>
          <div class="field">
            <label for="cr-employment" class="field__label"
              >Situation professionnelle <span class="field__req" aria-hidden="true">*</span></label
            >
            <select
              id="cr-employment"
              required
              [attr.aria-invalid]="bad('employmentStatus')"
              class="select"
              formControlName="employmentStatus"
            >
              <option value="" disabled>Choisir…</option>
              @for (o of employment; track o.value) {
                <option [value]="o.value">{{ o.label }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label for="cr-purpose" class="field__label"
              >Usage prévu <span class="field__req" aria-hidden="true">*</span></label
            >
            <select
              id="cr-purpose"
              required
              [attr.aria-invalid]="bad('accountPurpose')"
              class="select"
              formControlName="accountPurpose"
            >
              <option value="" disabled>Choisir…</option>
              @for (o of purposes; track o.value) {
                <option [value]="o.value">{{ o.label }}</option>
              }
            </select>
          </div>
        </div>
        <div class="field">
          <label for="cr-line1" class="field__label"
            >Adresse <span class="field__req" aria-hidden="true">*</span></label
          >
          <input
            id="cr-line1"
            required
            [attr.aria-invalid]="bad('line1')"
            class="input"
            autocomplete="street-address"
            formControlName="line1"
          />
        </div>
        <div class="dr__grid">
          <div class="field">
            <label for="cr-city" class="field__label"
              >Ville <span class="field__req" aria-hidden="true">*</span></label
            >
            <input
              id="cr-city"
              required
              [attr.aria-invalid]="bad('city')"
              class="input"
              formControlName="city"
            />
          </div>
          <div class="field">
            <label for="cr-state" class="field__label"
              >Province <span class="field__req" aria-hidden="true">*</span></label
            >
            <input
              id="cr-state"
              required
              [attr.aria-invalid]="bad('state')"
              class="input"
              formControlName="state"
            />
          </div>
          <div class="field">
            <label for="cr-postal" class="field__label">Code postal (facultatif)</label>
            <input id="cr-postal" class="input" formControlName="postalCode" />
          </div>
        </div>
      } @else {
        <p class="dr__intro">
          L’activation crée votre carte avec un solde de 0 $. Une fois la carte prête, vous la
          chargez du montant de votre choix avec « Recharger ».
        </p>
        @if (v.walletCurrencies.length > 1) {
          <div class="field">
            <label for="cr-currency" class="field__label">Payer les frais avec</label>
            <select
              id="cr-currency"
              class="select"
              formControlName="currency"
              (change)="loadQuote()"
            >
              @for (c of v.walletCurrencies; track c) {
                <option [value]="c">{{ c === 'USD' ? 'Dollars (USD)' : 'Francs (CDF)' }}</option>
              }
            </select>
          </div>
        }
        @if (quote(); as q) {
          <dl class="dr__summary" data-quote>
            @if (q.currency !== 'USD' && !isZero(q.fee)) {
              <div>
                <dt>Cours appliqué</dt>
                <dd class="tabular">1 $ = {{ m(q.rate, q.currency) }}</dd>
              </div>
            }
            <div>
              <dt>Frais d’activation</dt>
              <dd class="tabular">{{ isZero(q.fee) ? 'Gratuit' : m(q.fee, q.currency) }}</dd>
            </div>
            <div>
              <dt>Solde de la carte à l’activation</dt>
              <dd class="tabular">{{ usd('0') }}</dd>
            </div>
            <div class="dr__total">
              <dt>Total débité</dt>
              <dd class="tabular" data-total>{{ m(q.accountAmount, q.currency) }}</dd>
            </div>
          </dl>
          <div class="field">
            <label for="cr-pin" class="field__label"
              >Votre code PIN <span class="field__req" aria-hidden="true">*</span></label
            >
            <div class="password-field">
              <input
                #pinInput
                id="cr-pin"
                type="password"
                inputmode="numeric"
                class="input"
                formControlName="pin"
                autocomplete="off"
                [attr.maxlength]="pinLength"
              />
              <kp-password-toggle [field]="pinInput" />
            </div>
          </div>
          @if (!isZero(q.fee)) {
            <p class="dr__note">
              Les frais sont prélevés tout de suite. Si l’émetteur refuse votre identité ou la
              carte, ils vous sont rendus automatiquement.
            </p>
          }
        }
      }
      @if (error(); as e) {
        <p class="alert alert--error" role="alert">{{ e }}</p>
      }
      <div class="dr__actions">
        @if (step() === 'amount') {
          <button type="button" class="btn btn--secondary" (click)="back()">Retour</button>
        }
        <button type="submit" class="btn btn--primary" [disabled]="busy()">
          @if (busy()) {
            <kp-spinner />
          }
          {{ step() === 'info' ? 'Continuer' : quote() ? 'Activer ma carte' : 'Voir les frais' }}
        </button>
      </div>
    </form>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .dr__head {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 20px 20px 18px;
      border-bottom: 1px solid var(--border);
    }
    .dr__icon {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      color: #fff;
      background: linear-gradient(135deg, #2c6ae6 0%, var(--primary) 100%);
    }
    .dr__titles {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .dr__title {
      margin: 0;
      font-size: 18px;
    }
    .dr__step {
      color: var(--text-muted);
      font-size: 13.5px;
    }
    .dr__close {
      flex: none;
      width: 40px;
      height: 40px;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
    }
    .dr__close:hover {
      background: var(--bg);
      color: var(--text);
    }
    .dr__body {
      flex: 1;
      overflow-y: auto;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .dr__intro,
    .dr__note {
      margin: 0;
      color: var(--text-muted);
      font-size: 13.5px;
      line-height: 1.5;
    }
    .dr__grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 14px;
    }
    .dr__summary {
      margin: 0;
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--bg);
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 14px;
    }
    .dr__summary div {
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    .dr__summary dt {
      color: var(--text-muted);
    }
    .dr__summary dd {
      margin: 0;
      font-weight: 600;
    }
    .dr__total {
      padding-top: 6px;
      border-top: 1px solid var(--border);
    }
    .dr__total dd {
      font-weight: 800;
    }
    .dr__actions {
      margin-top: auto;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
    }
  `,
})
export class CardRequestDrawer {
  readonly ref = inject<DialogRef<VirtualCardDto>>(DialogRef);
  private readonly data = inject<CardRequestData>(DIALOG_DATA);
  private readonly api = inject(SpaceApiService);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly v = this.data.view;
  readonly employment = options(CARD_EMPLOYMENT_STATUSES);
  readonly purposes = options(CARD_ACCOUNT_PURPOSES);
  readonly pinLength = PIN_LENGTH;
  readonly today = new Date().toISOString().slice(0, 10);

  private readonly h = this.v.holder;
  readonly form = this.fb.group({
    email: [this.h?.email ?? this.v.prefill.email ?? ''],
    placeOfBirth: [this.h?.placeOfBirth ?? ''],
    occupation: [this.h?.occupation ?? ''],
    employmentStatus: [this.h?.employmentStatus ?? ''],
    accountPurpose: [this.h?.accountPurpose ?? ''],
    line1: [this.h?.line1 ?? this.v.prefill.line1 ?? ''],
    city: [this.h?.city ?? this.v.prefill.city ?? 'Kinshasa'],
    state: [this.h?.state ?? 'Kinshasa'],
    postalCode: [this.h?.postalCode && this.h.postalCode !== '00000' ? this.h.postalCode : ''],
    birthDate: [''],
    currency: [this.v.walletCurrencies[0] ?? 'USD'],
    pin: [''],
  });

  readonly step = signal<'info' | 'amount'>('info');
  /** « Continuer » cliqué : les champs obligatoires vides sont signalés. */
  readonly checked = signal(false);
  readonly quote = signal<CardQuoteDto | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private readonly key = newOperationKey();

  usd(v: string): string {
    return spaceMoney(v, 'USD');
  }

  m(v: string, currency: string): string {
    return spaceMoney(v, currency);
  }

  constructor() {
    // Après un « Continuer » incomplet, le message suit la saisie
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.step() !== 'info' || !this.checked()) return;
      const missing = this.missingFields();
      this.error.set(
        missing.length ? `Complétez : ${missing.map((k) => REQUIRED_LABELS[k]).join(', ')}.` : null,
      );
    });
  }

  /** Champs obligatoires encore vides. */
  missingFields(): RequiredField[] {
    const f = this.form.getRawValue();
    return (Object.keys(REQUIRED_LABELS) as RequiredField[]).filter(
      (k) => (k !== 'birthDate' || this.v.birthDateRequired) && !f[k].trim(),
    );
  }

  bad(key: RequiredField): true | null {
    return this.checked() && this.missingFields().includes(key) ? true : null;
  }

  isZero(v: string): boolean {
    return Number(v) === 0;
  }

  /** Frais d'activation dans la devise du portefeuille choisi. */
  async loadQuote(): Promise<void> {
    this.quote.set(null);
    this.error.set(null);
    const currency = this.form.controls.currency.value;
    await this.run(async () =>
      this.quote.set(await this.api.cardQuote({ kind: 'ISSUE', currency })),
    );
  }

  back(): void {
    this.error.set(null);
    this.quote.set(null);
    this.step.set('info');
  }

  async next(): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    const f = this.form.getRawValue();
    if (this.step() === 'info') {
      this.checked.set(true);
      const missing = this.missingFields();
      if (missing.length) {
        this.error.set(`Complétez : ${missing.map((k) => REQUIRED_LABELS[k]).join(', ')}.`);
        document.getElementById(FIELD_IDS[missing[0]!])?.focus();
        return;
      }
      if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) {
        this.error.set('Adresse e-mail invalide.');
        return;
      }
      this.checked.set(false);
      this.step.set('amount');
      await this.loadQuote();
      return;
    }
    if (!this.quote()) {
      await this.loadQuote();
      return;
    }
    if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(f.pin)) {
      this.error.set(`Saisissez votre code PIN à ${PIN_LENGTH} chiffres.`);
      return;
    }
    await this.run(async () => {
      const card = await this.api.requestCard({
        holder: {
          email: f.email.trim(),
          placeOfBirth: f.placeOfBirth.trim(),
          occupation: f.occupation.trim(),
          employmentStatus: f.employmentStatus as never,
          accountPurpose: f.accountPurpose as never,
          line1: f.line1.trim(),
          city: f.city.trim(),
          state: f.state.trim(),
          postalCode: f.postalCode.trim(),
        },
        ...(this.v.birthDateRequired ? { birthDate: f.birthDate } : {}),
        currency: f.currency as 'USD' | 'CDF',
        pin: f.pin,
        idempotencyKey: this.key,
      });
      this.ref.close(card);
    });
  }

  private async run(task: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await task();
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'TRANSFER_PIN_INVALID' || e.code === 'TRANSFER_PIN_LOCKED') {
        this.form.controls.pin.setValue('');
      }
      this.error.set(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.busy.set(false);
    }
  }
}
