import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import {
  CARD_ACCOUNT_PURPOSES,
  CARD_EMPLOYMENT_STATUSES,
  CARD_INCOME_RANGES,
  CARD_MONTHLY_VOLUMES,
  PIN_LENGTH,
} from '../../domain';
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

/** Champs du titulaire : obligatoires sauf le code postal. */
const REQUIRED = [
  'email',
  'placeOfBirth',
  'occupation',
  'employmentStatus',
  'accountPurpose',
  'annualSalary',
  'expectedMonthlyVolume',
  'line1',
  'city',
  'state',
] as const;

/**
 * Activation d'une carte virtuelle (D51), dans un panneau à droite : 1) informations demandées par
 * l'émetteur pour vérifier l'identité (préremplies) ; 2) premier chargement en dollars, payé en
 * dollars ou en francs au cours KinPay, montants affichés puis confirmés par le code PIN.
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
          L’émetteur de la carte vérifie votre identité. Vos nom, date de naissance et pièce
          d’identité sont repris de votre compte vérifié ; complétez les informations suivantes.
        </p>
        <div class="field">
          <label for="cr-email" class="field__label">Adresse e-mail</label>
          <input
            id="cr-email"
            class="input"
            type="email"
            autocomplete="email"
            formControlName="email"
          />
          <span class="field__hint">Les messages de l’émetteur de la carte y seront envoyés.</span>
        </div>
        <div class="dr__grid">
          <div class="field">
            <label for="cr-birth" class="field__label">Lieu de naissance</label>
            <input id="cr-birth" class="input" formControlName="placeOfBirth" />
          </div>
          <div class="field">
            <label for="cr-occupation" class="field__label">Profession</label>
            <input id="cr-occupation" class="input" formControlName="occupation" />
          </div>
          <div class="field">
            <label for="cr-employment" class="field__label">Situation professionnelle</label>
            <select id="cr-employment" class="select" formControlName="employmentStatus">
              <option value="" disabled>Choisir…</option>
              @for (o of employment; track o.value) {
                <option [value]="o.value">{{ o.label }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label for="cr-purpose" class="field__label">Usage prévu</label>
            <select id="cr-purpose" class="select" formControlName="accountPurpose">
              <option value="" disabled>Choisir…</option>
              @for (o of purposes; track o.value) {
                <option [value]="o.value">{{ o.label }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label for="cr-salary" class="field__label">Revenu annuel</label>
            <select id="cr-salary" class="select" formControlName="annualSalary">
              <option value="" disabled>Choisir…</option>
              @for (o of incomes; track o.value) {
                <option [value]="o.value">{{ o.label }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label for="cr-volume" class="field__label">Dépenses mensuelles prévues</label>
            <select id="cr-volume" class="select" formControlName="expectedMonthlyVolume">
              <option value="" disabled>Choisir…</option>
              @for (o of volumes; track o.value) {
                <option [value]="o.value">{{ o.label }}</option>
              }
            </select>
          </div>
        </div>
        <div class="field">
          <label for="cr-line1" class="field__label">Adresse</label>
          <input
            id="cr-line1"
            class="input"
            autocomplete="street-address"
            formControlName="line1"
          />
        </div>
        <div class="dr__grid">
          <div class="field">
            <label for="cr-city" class="field__label">Ville</label>
            <input id="cr-city" class="input" formControlName="city" />
          </div>
          <div class="field">
            <label for="cr-state" class="field__label">Province</label>
            <input id="cr-state" class="input" formControlName="state" />
          </div>
          <div class="field">
            <label for="cr-postal" class="field__label">Code postal (facultatif)</label>
            <input id="cr-postal" class="input" formControlName="postalCode" />
          </div>
        </div>
      } @else {
        <div class="dr__grid">
          <div class="field">
            <label for="cr-amount" class="field__label">Premier chargement (dollars)</label>
            <input
              id="cr-amount"
              class="input"
              inputmode="decimal"
              autocomplete="off"
              formControlName="amount"
              (input)="quote.set(null)"
            />
            <span class="field__hint">Minimum {{ usd(v.minIssueAmount) }}.</span>
          </div>
          @if (v.walletCurrencies.length > 1) {
            <div class="field">
              <label for="cr-currency" class="field__label">Payer avec</label>
              <select
                id="cr-currency"
                class="select"
                formControlName="currency"
                (change)="quote.set(null)"
              >
                @for (c of v.walletCurrencies; track c) {
                  <option [value]="c">{{ c === 'USD' ? 'Dollars (USD)' : 'Francs (CDF)' }}</option>
                }
              </select>
            </div>
          }
        </div>
        @if (quote(); as q) {
          <dl class="dr__summary" data-quote>
            <div>
              <dt>Chargé sur la carte</dt>
              <dd class="tabular">{{ usd(q.cardAmount) }}</dd>
            </div>
            @if (q.currency !== 'USD') {
              <div>
                <dt>Cours appliqué</dt>
                <dd class="tabular">1 $ = {{ m(q.rate, q.currency) }}</dd>
              </div>
            }
            <div>
              <dt>Frais d’activation</dt>
              <dd class="tabular">{{ m(q.fee, q.currency) }}</dd>
            </div>
            <div class="dr__total">
              <dt>Total débité</dt>
              <dd class="tabular" data-total>{{ m(q.accountAmount, q.currency) }}</dd>
            </div>
          </dl>
          <div class="field">
            <label for="cr-pin" class="field__label">Votre code PIN</label>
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
          <p class="dr__note">
            L’argent est réservé tout de suite. Si l’émetteur refuse votre identité ou la carte, il
            vous est rendu automatiquement, frais compris.
          </p>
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
          {{ step() === 'info' ? 'Continuer' : quote() ? 'Activer ma carte' : 'Voir les montants' }}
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
  readonly incomes = options(CARD_INCOME_RANGES);
  readonly volumes = options(CARD_MONTHLY_VOLUMES);
  readonly pinLength = PIN_LENGTH;

  private readonly h = this.v.holder;
  readonly form = this.fb.group({
    email: [this.h?.email ?? this.v.prefill.email ?? ''],
    placeOfBirth: [this.h?.placeOfBirth ?? ''],
    occupation: [this.h?.occupation ?? ''],
    employmentStatus: [this.h?.employmentStatus ?? ''],
    accountPurpose: [this.h?.accountPurpose ?? ''],
    annualSalary: [this.h?.annualSalary ?? ''],
    expectedMonthlyVolume: [this.h?.expectedMonthlyVolume ?? ''],
    line1: [this.h?.line1 ?? this.v.prefill.line1 ?? ''],
    city: [this.h?.city ?? this.v.prefill.city ?? 'Kinshasa'],
    state: [this.h?.state ?? 'Kinshasa'],
    postalCode: [this.h?.postalCode && this.h.postalCode !== '00000' ? this.h.postalCode : ''],
    amount: [this.v.minIssueAmount],
    currency: [this.v.walletCurrencies[0] ?? 'USD'],
    pin: [''],
  });

  readonly step = signal<'info' | 'amount'>('info');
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
      if (REQUIRED.some((k) => !f[k].trim())) {
        this.error.set('Complétez toutes les informations (seul le code postal est facultatif).');
        return;
      }
      if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) {
        this.error.set('Adresse e-mail invalide.');
        return;
      }
      this.step.set('amount');
      return;
    }
    const amount = f.amount.replace(/\s/g, '').replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      this.error.set('Indiquez un montant en dollars (2 décimales au plus).');
      return;
    }
    if (!this.quote()) {
      await this.run(async () =>
        this.quote.set(await this.api.cardQuote({ kind: 'ISSUE', amount, currency: f.currency })),
      );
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
          annualSalary: f.annualSalary as never,
          expectedMonthlyVolume: f.expectedMonthlyVolume as never,
          line1: f.line1.trim(),
          city: f.city.trim(),
          state: f.state.trim(),
          postalCode: f.postalCode.trim(),
        },
        amount,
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
