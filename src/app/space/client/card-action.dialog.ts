import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { PIN_LENGTH } from '../../domain';
import type { CardQuoteDto, CardRevealDto, VirtualCardDto } from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { SpaceApiService } from '../../core/space/space-api.service';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { newOperationKey } from '../../admin/transactions/transactions-display';
import { spaceMoney } from '../space-display';
import { groupCardNumber } from './virtual-card.ui';

/** Action sur une carte : recharger, retirer vers le portefeuille, voir le numéro, dégeler. */
export type CardAction = 'FUND' | 'UNLOAD' | 'REVEAL' | 'UNFREEZE';

export interface CardActionData {
  card: VirtualCardDto;
  action: CardAction;
  /** Portefeuilles proposés (USD, CDF). */
  currencies: string[];
  /** Minimum de recharge (dollars). */
  minFund: string;
}

const COPY: Record<CardAction, { title: string; subtitle: string; submit: string }> = {
  FUND: {
    title: 'Recharger la carte',
    subtitle: 'Depuis votre portefeuille en dollars, ou en francs au cours KinPay.',
    submit: 'Recharger',
  },
  UNLOAD: {
    title: 'Retirer vers mon portefeuille',
    subtitle: 'Le solde retiré de la carte est crédité sur le portefeuille choisi.',
    submit: 'Retirer',
  },
  REVEAL: {
    title: 'Numéro de la carte',
    subtitle: 'Pour payer en ligne. Ne le communiquez à personne.',
    submit: 'Afficher',
  },
  UNFREEZE: {
    title: 'Dégeler la carte',
    subtitle: 'La carte pourra de nouveau payer.',
    submit: 'Dégeler',
  },
};

/** Le numéro affiché se masque seul après une minute. */
const REVEAL_MS = 60_000;

/**
 * Fenêtre d'une action sur une carte virtuelle (D51), confirmée par le code PIN. Recharge et
 * retrait : montant en dollars, portefeuille au choix, montants calculés avant la confirmation.
 */
@Component({
  selector: 'kp-card-action-dialog',
  imports: [ReactiveFormsModule, DialogShellComponent, PasswordToggleComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-dialog-shell
      titleId="card-action-title"
      [title]="copy.title"
      [subtitle]="copy.subtitle"
      [icon]="money ? 'currency' : 'shield'"
      tone="primary"
    >
      @if (revealed(); as r) {
        <div class="ca__reveal" data-reveal>
          <div class="ca__line">
            <span class="ca__label">Numéro</span>
            <strong class="ca__value tabular" data-number>{{ group(r.number ?? '') }}</strong>
            <button type="button" class="btn btn--secondary btn--sm" (click)="copyNumber(r.number)">
              Copier
            </button>
          </div>
          <div class="ca__pair">
            <div>
              <span class="ca__label">Expiration</span>
              <strong class="tabular">{{ r.expiry ?? '—' }}</strong>
            </div>
            <div>
              <span class="ca__label">CVV</span>
              <strong class="tabular" data-cvv>{{ r.cvv ?? '—' }}</strong>
            </div>
          </div>
          <div class="ca__line">
            <span class="ca__label">Titulaire</span>
            <strong>{{ r.holderName }}</strong>
          </div>
          <p class="ca__hint">Ces informations se masquent automatiquement dans une minute.</p>
        </div>
      } @else {
        <form class="ca__form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          @if (money) {
            <div class="ca__row">
              <div class="field">
                <label for="ca-amount" class="field__label">Montant (dollars)</label>
                <input
                  id="ca-amount"
                  class="input"
                  inputmode="decimal"
                  autocomplete="off"
                  formControlName="amount"
                  (input)="quote.set(null)"
                />
                @if (data.action === 'FUND') {
                  <span class="field__hint">Minimum {{ usd(data.minFund) }}.</span>
                } @else {
                  <span class="field__hint">Solde de la carte : {{ usd(data.card.balance) }}.</span>
                }
              </div>
              @if (data.currencies.length > 1) {
                <div class="field">
                  <label for="ca-currency" class="field__label">{{
                    data.action === 'FUND' ? 'Payer avec' : 'Créditer'
                  }}</label>
                  <select
                    id="ca-currency"
                    class="select"
                    formControlName="currency"
                    (change)="quote.set(null)"
                  >
                    @for (c of data.currencies; track c) {
                      <option [value]="c">
                        {{ c === 'USD' ? 'Dollars (USD)' : 'Francs (CDF)' }}
                      </option>
                    }
                  </select>
                </div>
              }
            </div>
            @if (quote(); as q) {
              <dl class="ca__summary" data-quote>
                <div>
                  <dt>
                    {{ data.action === 'FUND' ? 'Chargé sur la carte' : 'Retiré de la carte' }}
                  </dt>
                  <dd class="tabular">{{ usd(q.cardAmount) }}</dd>
                </div>
                @if (q.currency !== 'USD') {
                  <div>
                    <dt>Cours appliqué</dt>
                    <dd class="tabular">1 $ = {{ m(q.rate, q.currency) }}</dd>
                  </div>
                }
                @if (data.action === 'FUND') {
                  <div>
                    <dt>Frais</dt>
                    <dd class="tabular">{{ m(q.fee, q.currency) }}</dd>
                  </div>
                }
                <div class="ca__total">
                  <dt>
                    {{ data.action === 'FUND' ? 'Total débité' : 'Crédité sur votre compte' }}
                  </dt>
                  <dd class="tabular" data-total>{{ m(q.accountAmount, q.currency) }}</dd>
                </div>
              </dl>
            }
          }
          @if (!money || quote()) {
            <div class="field">
              <label for="ca-pin" class="field__label">Votre code PIN</label>
              <div class="password-field">
                <input
                  #pinInput
                  id="ca-pin"
                  type="password"
                  inputmode="numeric"
                  class="input"
                  formControlName="pin"
                  autocomplete="off"
                  [attr.maxlength]="pinLength"
                  [attr.aria-invalid]="!!pinError() || null"
                />
                <kp-password-toggle [field]="pinInput" />
              </div>
              @if (pinError(); as e) {
                <span class="field__error">{{ e }}</span>
              }
            </div>
          }
          @if (error(); as e) {
            <p class="alert alert--error" role="alert">{{ e }}</p>
          }
        </form>
      }
      <ng-container ngProjectAs="[dialogFooter]">
        <button type="button" class="btn btn--secondary" (click)="ref.close()">
          {{ revealed() ? 'Fermer' : 'Annuler' }}
        </button>
        @if (!revealed()) {
          <button type="button" class="btn btn--primary" [disabled]="busy()" (click)="submit()">
            @if (busy()) {
              <kp-spinner />
            }
            {{ money && !quote() ? 'Voir les montants' : copy.submit }}
          </button>
        }
      </ng-container>
    </kp-dialog-shell>
  `,
  styles: `
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .ca__form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .ca__row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    .ca__row .field:only-child {
      grid-column: 1 / -1;
    }
    .ca__summary {
      margin: 0;
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--bg);
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 14px;
    }
    .ca__summary div {
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    .ca__summary dt {
      color: var(--text-muted);
    }
    .ca__summary dd {
      margin: 0;
      font-weight: 600;
    }
    .ca__total {
      padding-top: 6px;
      border-top: 1px solid var(--border);
    }
    .ca__total dd {
      font-weight: 800;
    }
    .ca__reveal {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .ca__line {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .ca__line .ca__label {
      width: 100%;
    }
    .ca__value {
      font-size: 20px;
      letter-spacing: 0.06em;
    }
    .ca__pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      font-size: 18px;
    }
    .ca__label {
      display: block;
      color: var(--text-muted);
      font-size: 12.5px;
    }
    .ca__hint {
      margin: 0;
      color: var(--text-muted);
      font-size: 13px;
    }
  `,
})
export class CardActionDialog implements OnDestroy {
  readonly ref = inject<DialogRef<boolean>>(DialogRef);
  readonly data = inject<CardActionData>(DIALOG_DATA);
  private readonly api = inject(SpaceApiService);
  private readonly snackbar = inject(SnackbarService);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly copy = COPY[this.data.action];
  readonly money = this.data.action === 'FUND' || this.data.action === 'UNLOAD';
  readonly pinLength = PIN_LENGTH;
  readonly form = this.fb.group({
    amount: [''],
    currency: [this.data.currencies[0] ?? 'USD'],
    pin: [''],
  });
  readonly quote = signal<CardQuoteDto | null>(null);
  readonly revealed = signal<CardRevealDto | null>(null);
  readonly busy = signal(false);
  readonly pinError = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  private readonly key = newOperationKey();
  private timer: ReturnType<typeof setTimeout> | null = null;

  ngOnDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
    this.revealed.set(null);
  }

  usd(v: string): string {
    return spaceMoney(v, 'USD');
  }

  m(v: string, currency: string): string {
    return spaceMoney(v, currency);
  }

  group(n: string): string {
    return groupCardNumber(n);
  }

  async submit(): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    const { amount, currency, pin } = this.form.getRawValue();
    const value = amount.replace(/\s/g, '').replace(',', '.');
    if (this.money && !this.quote()) {
      if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
        this.error.set('Indiquez un montant en dollars (2 décimales au plus).');
        return;
      }
      await this.run(async () => {
        this.quote.set(
          await this.api.cardQuote({
            kind: this.data.action as 'FUND' | 'UNLOAD',
            amount: value,
            currency,
          }),
        );
      });
      return;
    }
    if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) {
      this.pinError.set(`Saisissez votre code PIN à ${PIN_LENGTH} chiffres.`);
      return;
    }
    this.pinError.set(null);
    const id = this.data.card.id;
    await this.run(async () => {
      switch (this.data.action) {
        case 'REVEAL': {
          this.revealed.set(await this.api.revealCard(id, pin));
          this.timer = setTimeout(() => this.ref.close(false), REVEAL_MS);
          return;
        }
        case 'UNFREEZE':
          await this.api.unfreezeCard(id, pin);
          this.snackbar.success('Carte dégelée.');
          this.ref.close(true);
          return;
        default: {
          const input = {
            amount: value,
            currency: currency as 'USD' | 'CDF',
            pin,
            idempotencyKey: this.key,
          };
          const op =
            this.data.action === 'FUND'
              ? await this.api.fundCard(id, input)
              : await this.api.unloadCard(id, input);
          if (op.status === 'FAILED') {
            this.error.set(op.failureReason ?? 'Opération refusée. Votre compte a été remboursé.');
            this.quote.set(null);
            return;
          }
          this.snackbar.success(
            op.status === 'SUCCESS'
              ? this.data.action === 'FUND'
                ? 'Carte rechargée.'
                : 'Argent crédité sur votre compte.'
              : 'Opération en cours de confirmation.',
          );
          this.ref.close(true);
        }
      }
    });
  }

  async copyNumber(value: string | null): Promise<void> {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      this.snackbar.success('Numéro copié.');
    } catch {
      this.snackbar.error('Copie impossible sur cet appareil.');
    }
  }

  private async run(task: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await task();
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'TRANSFER_PIN_INVALID' || e.code === 'TRANSFER_PIN_LOCKED') {
        this.pinError.set(e.message);
        this.form.controls.pin.setValue('');
      } else {
        this.error.set(Object.values(e.fields)[0] ?? e.message);
      }
    } finally {
      this.busy.set(false);
    }
  }
}
