import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { OnInit } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  CRYPTO_CURRENCY,
  CRYPTO_DEPOSIT_MIN,
  CRYPTO_NETWORKS,
  ERROR_MESSAGES,
  PIN_LENGTH,
  cryptoAddressValid,
} from '../../domain';
import type {
  CryptoAvailabilityDto,
  CryptoOfferDto,
  CryptoQuoteDto,
  MobileMoneyOperationDto,
  WalletDto,
} from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { SpaceApiService } from '../../core/space/space-api.service';
import { SpaceStore } from '../../core/space/space.store';
import {
  amountError,
  newOperationKey,
  normalizeAmount,
} from '../../admin/transactions/transactions-display';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { spaceMoney } from '../space-display';
import { CryptoCoinComponent, cryptoParamLabel, matchesCryptoParam } from './crypto-coin.ui';
import { qrPath } from './space-receive.page';

export type CryptoDirection = 'DEPOSIT' | 'WITHDRAWAL';
type Step = 'form' | 'confirm' | 'waiting' | 'done';

/** Intervalle de suivi d'une opération en attente. */
export const CRYPTO_POLL_MS = 4000;

const QUICK_AMOUNTS = ['10', '20', '50', '100'];

const COPY = {
  DEPOSIT: {
    icon: 'arrow-down' as const,
    title: 'Ajouter de l’argent en crypto',
    subtitle: 'Payez en cryptomonnaie ; votre portefeuille en dollars est crédité.',
    submit: 'Créer la facture',
    success: 'Argent ajouté',
    failure: 'Paiement non abouti',
    tips: [
      'Choisissez la crypto et le réseau, puis le montant en dollars à ajouter.',
      'Envoyez exactement la quantité indiquée, sur le réseau indiqué, avant l’expiration.',
      'Les frais du partenaire de paiement s’ajoutent au montant ; ceux de KinPay sont retenus sur le crédit.',
      'Votre portefeuille en dollars est crédité dès la confirmation sur la blockchain.',
    ],
  },
  WITHDRAWAL: {
    icon: 'arrow-up' as const,
    title: 'Envoyer de la crypto',
    subtitle: 'Envoyez des dollars de votre portefeuille en cryptomonnaie vers une adresse.',
    submit: 'Envoyer',
    success: 'Envoi effectué',
    failure: 'Envoi non abouti',
    tips: [
      'L’adresse reçoit le montant exact ; les frais sont à votre charge.',
      'Vérifiez l’adresse et le réseau : un envoi sur le mauvais réseau est perdu.',
      'En cas d’échec, votre compte est remboursé automatiquement, frais compris.',
      'Chaque envoi se confirme avec votre code PIN.',
    ],
  },
};

/**
 * Crypto money par le partenaire Fondeka (D50) : « Ajouter de l'argent » (facture crypto : adresse,
 * quantité, QR code, expiration) et « Envoyer » (adresse vérifiée selon le réseau, code PIN).
 * Montants en dollars, portefeuille en dollars. Le sens vient de la route (data.direction).
 */
@Component({
  selector: 'kp-space-crypto-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IconComponent,
    PageHeaderComponent,
    PasswordToggleComponent,
    SpinnerComponent,
    CryptoCoinComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header [icon]="copy.icon" [title]="title" [subtitle]="copy.subtitle" />
    <div class="page-body">
      <div class="page-split">
        <div class="page-split__main">
          @if (availability(); as a) {
            @if (!a.enabled) {
              <section class="card cr__state" data-off>
                <span class="cr__badge cr__badge--ko" aria-hidden="true"
                  ><kp-icon name="alert" [size]="26"
                /></span>
                <h2>Crypto money indisponible</h2>
                <p>La crypto money n’est pas encore ouverte. Réessayez plus tard.</p>
                <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
              </section>
            } @else if (offers().length === 0) {
              <section class="card cr__state" data-unknown>
                <span class="cr__badge cr__badge--ko" aria-hidden="true"
                  ><kp-icon name="alert" [size]="26"
                /></span>
                <h2>Crypto non proposée</h2>
                <p>Cette cryptomonnaie n’est pas proposée pour l’instant.</p>
                <a class="btn btn--secondary" [routerLink]="home() + '/crypto'">Voir les cryptos</a>
              </section>
            } @else {
              @switch (step()) {
                @case ('form') {
                  <form class="card cr__form" [formGroup]="form" (ngSubmit)="review()" novalidate>
                    @if (asset && offers()[0]; as first) {
                      <a class="cr__change" [routerLink]="home() + '/crypto'">
                        <kp-crypto-coin [asset]="first.asset" [logo]="first.logoUrl" [size]="36" />
                        <span class="cr__change-text">
                          <strong>{{ first.assetName }}</strong>
                          @if (offers().length === 1) {
                            <span>Réseau {{ first.networkName }}</span>
                          }
                        </span>
                        <span class="cr__change-link">Changer de crypto</span>
                      </a>
                    }
                    <fieldset class="cr__offers" [hidden]="!!asset && offers().length === 1">
                      <legend class="field__label">
                        {{ asset ? 'Réseau' : 'Crypto et réseau' }}
                      </legend>
                      @for (o of offers(); track o.code) {
                        <label class="cr__offer" [class.is-active]="offer()?.code === o.code">
                          <input
                            type="radio"
                            formControlName="offer"
                            [value]="o.code"
                            [attr.data-offer]="o.code"
                          />
                          <kp-crypto-coin [asset]="o.asset" [logo]="o.logoUrl" />
                          <span class="cr__offer-text">
                            @if (asset) {
                              <strong>{{ o.networkName }}</strong>
                              <span>Adresse : {{ o.addressHint }}</span>
                            } @else {
                              <strong>{{ o.assetName }}</strong>
                              <span>Réseau {{ o.networkName }}</span>
                            }
                          </span>
                        </label>
                      }
                    </fieldset>

                    <div class="field">
                      <label for="cr-amount" class="field__label">{{ amountLabel }}</label>
                      <div class="cr__amount">
                        <input
                          id="cr-amount"
                          class="input tabular"
                          inputmode="decimal"
                          formControlName="amount"
                          autocomplete="off"
                          [attr.aria-invalid]="!!error('amount') || null"
                        />
                        <span aria-hidden="true">$</span>
                      </div>
                      <div class="cr__chips">
                        @for (q of quickAmounts(); track q) {
                          <button type="button" class="cr__chip" (click)="setAmount(q)">
                            {{ money(q) }}
                          </button>
                        }
                      </div>
                      @if (direction === 'DEPOSIT') {
                        <span class="field__hint">Minimum {{ money(depositMin) }}.</span>
                      }
                      @if (error('amount'); as e) {
                        <span class="field__error">{{ e }}</span>
                      }
                    </div>

                    @if (direction === 'WITHDRAWAL') {
                      <div class="field">
                        <label for="cr-address" class="field__label">Adresse du destinataire</label>
                        <input
                          id="cr-address"
                          class="input cr__mono"
                          formControlName="address"
                          autocomplete="off"
                          spellcheck="false"
                          [attr.aria-invalid]="!!error('address') || null"
                        />
                        @if (offer(); as o) {
                          <span class="field__hint"
                            >Adresse {{ o.networkName }} : {{ o.addressHint }}.</span
                          >
                        }
                        @if (error('address'); as e) {
                          <span class="field__error">{{ e }}</span>
                        }
                      </div>
                      <div class="field">
                        <label for="cr-note" class="field__label">Note (facultatif)</label>
                        <input id="cr-note" class="input" formControlName="note" maxlength="140" />
                      </div>
                    }

                    @if (offer(); as o) {
                      <p class="cr__warn" role="note">
                        <kp-icon name="alert" [size]="18" />
                        <span
                          >Uniquement du <strong>{{ o.asset }}</strong> sur le réseau
                          <strong>{{ o.networkName }}</strong>. Une autre crypto ou un autre réseau
                          serait perdu.</span
                        >
                      </p>
                    }
                    <button type="submit" class="btn btn--primary" [disabled]="busy()">
                      @if (busy()) {
                        <kp-spinner />
                      }
                      Continuer
                    </button>
                  </form>
                }

                @case ('confirm') {
                  @if (quote(); as q) {
                    <form
                      class="card cr__form"
                      [formGroup]="pinForm"
                      (ngSubmit)="submit()"
                      novalidate
                    >
                      <h2 class="card__title">Vérifiez avant de confirmer</h2>
                      <dl class="cr__kv">
                        <div>
                          <dt>Crypto</dt>
                          <dd>{{ offer()?.assetName }} · {{ offer()?.networkName }}</dd>
                        </div>
                        @if (direction === 'WITHDRAWAL') {
                          <div>
                            <dt>Vers</dt>
                            <dd class="cr__mono">{{ address() }}</dd>
                          </div>
                        }
                        <div>
                          <dt>{{ direction === 'DEPOSIT' ? 'Montant' : 'Reçu par l’adresse' }}</dt>
                          <dd class="tabular">{{ money(q.amount) }}</dd>
                        </div>
                        <div>
                          <dt>Frais du partenaire</dt>
                          <dd class="tabular">{{ money(q.providerFee) }}</dd>
                        </div>
                        <div>
                          <dt>Frais KinPay</dt>
                          <dd class="tabular">{{ money(q.fee) }}</dd>
                        </div>
                        @if (direction === 'DEPOSIT') {
                          <div>
                            <dt>À payer en crypto (contre-valeur)</dt>
                            <dd class="tabular">{{ money(q.payAmount) }}</dd>
                          </div>
                        }
                        <div class="cr__total">
                          <dt>
                            {{
                              direction === 'DEPOSIT' ? 'Crédité sur votre compte' : 'Total débité'
                            }}
                          </dt>
                          <dd class="tabular">{{ money(q.accountAmount) }}</dd>
                        </div>
                      </dl>
                      @if (direction === 'WITHDRAWAL') {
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
                              [attr.aria-invalid]="!!pinError() || null"
                            />
                            <kp-password-toggle [field]="pinInput" />
                          </div>
                          @if (pinError(); as e) {
                            <span class="field__error">{{ e }}</span>
                          }
                        </div>
                      }
                      <div class="cr__actions">
                        <button type="submit" class="btn btn--primary" [disabled]="busy()">
                          @if (busy()) {
                            <kp-spinner />
                          }
                          {{ copy.submit }}
                        </button>
                        <button
                          type="button"
                          class="btn btn--secondary"
                          [disabled]="busy()"
                          (click)="step.set('form')"
                        >
                          Modifier
                        </button>
                      </div>
                    </form>
                  }
                }

                @case ('waiting') {
                  @if (operation(); as op) {
                    <section class="card cr__state" aria-live="polite">
                      @if (direction === 'DEPOSIT' && op.crypto?.address) {
                        <h2>Payez la facture</h2>
                        <p>
                          Envoyez exactement
                          <strong class="tabular" data-crypto-amount
                            >{{ op.crypto?.amount }} {{ op.crypto?.asset }}</strong
                          >
                          sur le réseau <strong>{{ op.crypto?.networkName }}</strong> à cette
                          adresse :
                        </p>
                        @if (qr(); as code) {
                          <svg
                            class="cr__qr"
                            role="img"
                            aria-label="QR code de l’adresse de paiement"
                            [attr.viewBox]="'0 0 ' + code.size + ' ' + code.size"
                          >
                            <rect [attr.width]="code.size" [attr.height]="code.size" fill="#fff" />
                            <path [attr.d]="code.path" fill="#0b1f44" />
                          </svg>
                        }
                        <p class="cr__mono cr__address" data-address>{{ op.crypto?.address }}</p>
                        <button type="button" class="btn btn--secondary" (click)="copyAddress()">
                          <kp-icon name="copy" [size]="18" />
                          Copier l’adresse
                        </button>
                        @if (op.crypto?.expiresAt; as exp) {
                          <p class="cr__muted">
                            <kp-icon name="clock" [size]="16" /> À payer avant {{ time(exp) }}
                          </p>
                        }
                        @if (op.crypto?.invoiceUrl; as url) {
                          <a class="cr__link" [href]="url" target="_blank" rel="noopener noreferrer"
                            >Ouvrir la facture du partenaire</a
                          >
                        }
                        <p class="cr__muted">
                          <kp-spinner /> En attente du paiement : cette page se met à jour toute
                          seule.
                        </p>
                      } @else {
                        <span class="cr__badge" aria-hidden="true"><kp-spinner /></span>
                        <h2>En attente de confirmation</h2>
                        <p class="cr__big tabular">{{ money(op.amount) }}</p>
                        <p>
                          {{
                            direction === 'DEPOSIT'
                              ? 'Préparation de la facture…'
                              : 'Votre compte a été débité. Le partenaire envoie la crypto vers l’adresse.'
                          }}
                        </p>
                      }
                      <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
                    </section>
                  }
                }

                @case ('done') {
                  @if (operation(); as op) {
                    <section class="card cr__state" aria-live="polite">
                      @if (op.status === 'SUCCESS') {
                        <span class="cr__badge cr__badge--ok" aria-hidden="true"
                          ><kp-icon name="check" [size]="26"
                        /></span>
                        <h2>{{ copy.success }}</h2>
                      } @else {
                        <span class="cr__badge cr__badge--ko" aria-hidden="true"
                          ><kp-icon name="alert" [size]="26"
                        /></span>
                        <h2>{{ copy.failure }}</h2>
                      }
                      <p class="cr__big tabular">{{ money(op.accountAmount) }}</p>
                      @if (op.status === 'FAILED') {
                        <p class="cr__warn" role="status">
                          <kp-icon name="alert" [size]="18" />
                          <span
                            >{{ op.failureReason ?? 'L’opération n’a pas abouti.' }}
                            @if (direction === 'WITHDRAWAL' && op.transactionId) {
                              Votre compte a été remboursé.
                            }
                          </span>
                        </p>
                      }
                      @if (op.transactionRef) {
                        <p class="cr__muted">Référence {{ op.transactionRef }}</p>
                      }
                      <div class="cr__actions">
                        <button type="button" class="btn btn--primary" (click)="again()">
                          {{ op.status === 'SUCCESS' ? 'Nouvelle opération' : 'Réessayer' }}
                        </button>
                        <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
                      </div>
                    </section>
                  }
                }
              }
            }
          } @else {
            <div class="cr__loading"><kp-spinner /></div>
          }
        </div>

        <aside class="page-split__side" aria-label="Informations">
          @if (wallet(); as w) {
            <section class="card">
              <h2 class="card__title">Mon solde en dollars</h2>
              <p class="cr__big tabular">{{ money(w.balance) }}</p>
            </section>
          }
          <section class="card">
            <h2 class="card__title">Bon à savoir</h2>
            <ul class="cr__tips">
              @for (t of copy.tips; track t) {
                <li>{{ t }}</li>
              }
            </ul>
            @if (availability()?.testMaxAmount; as max) {
              <p class="cr__muted">Recette : {{ money(max) }} au plus par opération.</p>
            }
          </section>
        </aside>
      </div>
    </div>
  `,
  styles: `
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .cr__loading {
      display: flex;
      justify-content: center;
      padding: 40px;
    }
    .cr__form {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .cr__offers {
      border: 0;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
    }
    .cr__offers[hidden] {
      display: none;
    }
    .cr__offer {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 14px;
      border: 1.5px solid var(--border);
      border-radius: 14px;
      cursor: pointer;
    }
    .cr__offer.is-active {
      border-color: var(--primary);
      box-shadow: 0 0 0 3px rgba(44, 106, 230, 0.12);
    }
    .cr__offer input {
      position: absolute;
      opacity: 0;
    }
    .cr__offer:focus-within {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .cr__change {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 44px;
      color: var(--text);
      font-weight: 600;
      text-decoration: none;
    }
    .cr__change:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .cr__change-text {
      display: flex;
      flex-direction: column;
      font-weight: 400;
      font-size: 13px;
      color: var(--text-muted);
    }
    .cr__change-text strong {
      font-size: 15px;
      color: var(--text);
    }
    .cr__change-link {
      margin-left: auto;
      color: var(--primary);
      font-size: 13.5px;
    }
    .cr__offer-text {
      display: flex;
      flex-direction: column;
      font-size: 13px;
      color: var(--text-muted);
    }
    .cr__offer-text strong {
      font-size: 15px;
      color: var(--text);
    }
    .cr__amount {
      position: relative;
    }
    .cr__amount span {
      position: absolute;
      right: 14px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--text-muted);
      font-weight: 700;
    }
    .cr__chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 8px;
    }
    .cr__chip {
      padding: 4px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-pill);
      background: var(--bg);
      font: inherit;
      font-size: 13px;
      cursor: pointer;
    }
    .cr__mono {
      font-family: ui-monospace, Menlo, Consolas, monospace;
      word-break: break-all;
    }
    .cr__warn {
      display: flex;
      gap: 8px;
      margin: 0;
      padding: 10px 12px;
      border-radius: 12px;
      font-size: 13.5px;
      background: rgba(242, 153, 0, 0.12);
    }
    .cr__warn kp-icon {
      flex: none;
    }
    .cr__kv {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .cr__kv div {
      display: flex;
      justify-content: space-between;
      gap: 16px;
    }
    .cr__kv dt {
      color: var(--text-muted);
    }
    .cr__kv dd {
      margin: 0;
      text-align: right;
      font-weight: 600;
    }
    .cr__total {
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }
    .cr__actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 10px;
    }
    .cr__state {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      text-align: center;
    }
    .cr__state h2,
    .cr__state p {
      margin: 0;
    }
    .cr__badge {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: var(--bg);
    }
    .cr__badge--ok {
      color: #fff;
      background: #1e9e5a;
    }
    .cr__badge--ko {
      color: #fff;
      background: #d93a3a;
    }
    .cr__big {
      font-size: 26px;
      font-weight: 800;
    }
    .cr__qr {
      width: 200px;
      height: 200px;
    }
    .cr__address {
      max-width: 340px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--bg);
    }
    .cr__muted {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--text-muted);
      font-size: 13.5px;
    }
    .cr__link {
      color: var(--primary);
      font-weight: 600;
    }
    .cr__tips {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 13.5px;
    }
  `,
})
export class SpaceCryptoPage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly snackbar = inject(SnackbarService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly route = inject(ActivatedRoute);
  readonly home = inject(SpaceStore).home;

  readonly direction: CryptoDirection =
    this.route.snapshot.data?.['direction'] === 'WITHDRAWAL' ? 'WITHDRAWAL' : 'DEPOSIT';
  readonly copy = COPY[this.direction];
  /** Paire (/crypto/usdt-trc20/…) ou crypto (/crypto/usdt/…) choisie ; null = toutes. */
  readonly asset = (this.route.snapshot.paramMap?.get('asset') ?? '').toLowerCase() || null;
  readonly title = this.asset
    ? this.direction === 'DEPOSIT'
      ? `Recevoir des ${cryptoParamLabel(this.asset)}`
      : `Envoyer des ${cryptoParamLabel(this.asset)}`
    : this.copy.title;
  readonly amountLabel =
    this.direction === 'DEPOSIT' ? 'Montant à ajouter (dollars)' : 'Montant à envoyer (dollars)';
  readonly pinLength = PIN_LENGTH;
  readonly depositMin = CRYPTO_DEPOSIT_MIN;

  readonly availability = signal<CryptoAvailabilityDto | null>(null);
  readonly wallets = signal<WalletDto[]>([]);
  readonly step = signal<Step>('form');
  readonly busy = signal(false);
  readonly quote = signal<CryptoQuoteDto | null>(null);
  readonly operation = signal<MobileMoneyOperationDto | null>(null);
  readonly pinError = signal<string | null>(null);
  readonly submitted = signal(false);

  readonly form = this.fb.group({ offer: [''], amount: [''], address: [''], note: [''] });
  readonly pinForm = this.fb.group({ pin: [''] });
  private readonly values = signal(this.form.getRawValue());
  private operationKey = newOperationKey();
  private timer: ReturnType<typeof setInterval> | null = null;

  /** Paires proposées, limitées à la crypto choisie s'il y en a une. */
  readonly offers = computed<CryptoOfferDto[]>(() =>
    (this.availability()?.offers ?? []).filter((o) => matchesCryptoParam(o, this.asset)),
  );
  readonly offer = computed<CryptoOfferDto | null>(
    () => this.offers().find((o) => o.code === this.values().offer) ?? null,
  );
  readonly address = computed(() => this.values().address.trim());
  readonly wallet = computed(() => this.wallets().find((w) => w.currency === CRYPTO_CURRENCY));
  readonly quickAmounts = computed(() => {
    const max = Number(this.availability()?.testMaxAmount ?? Infinity);
    return QUICK_AMOUNTS.filter((q) => Number(q) <= max);
  });
  readonly qr = computed(() => {
    const address = this.operation()?.crypto?.address;
    return address ? qrPath(address) : null;
  });

  constructor() {
    this.form.valueChanges.subscribe(() => this.values.set(this.form.getRawValue()));
    inject(DestroyRef).onDestroy(() => this.stopPolling());
  }

  ngOnInit(): void {
    void this.api
      .cryptoAvailability()
      .then((a) => {
        this.availability.set(a);
        const first = this.offers()[0];
        if (first) this.form.controls.offer.setValue(first.code);
      })
      .catch(() =>
        this.availability.set({
          enabled: false,
          currency: CRYPTO_CURRENCY,
          offers: [],
          testMaxAmount: null,
          sandbox: false,
        }),
      );
    void this.loadWallets();
  }

  private async loadWallets(): Promise<void> {
    try {
      this.wallets.set((await this.api.wallets()).wallets);
    } catch {
      this.wallets.set([]);
    }
  }

  money(value: string): string {
    return spaceMoney(value, CRYPTO_CURRENCY, '$');
  }

  time(iso: string): string {
    return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(
      new Date(iso),
    );
  }

  setAmount(value: string): void {
    this.form.controls.amount.setValue(value);
  }

  /** Message d'erreur d'un champ, affiché après « Continuer ». */
  error(field: 'amount' | 'address'): string | null {
    if (!this.submitted()) return null;
    const v = this.values();
    if (field === 'amount') {
      const problem = amountError(v.amount, 2);
      if (problem) return problem;
      // Minimum Fondeka d'une facture crypto (en dessous, le paiement serait perdu)
      if (
        this.direction === 'DEPOSIT' &&
        Number(normalizeAmount(v.amount)) < Number(this.depositMin)
      ) {
        return ERROR_MESSAGES.CRYPTO_AMOUNT_TOO_LOW;
      }
      return null;
    }
    if (this.direction !== 'WITHDRAWAL') return null;
    const network = this.offer()?.network ?? '';
    if (!v.address.trim()) return 'Indiquez l’adresse du destinataire.';
    return cryptoAddressValid(network, v.address)
      ? null
      : `Adresse invalide pour le réseau ${CRYPTO_NETWORKS[network]?.name ?? network}.`;
  }

  async review(): Promise<void> {
    this.submitted.set(true);
    const o = this.offer();
    if (!o || this.error('amount') || this.error('address')) return;
    this.busy.set(true);
    try {
      this.quote.set(
        await this.api.cryptoQuote({
          direction: this.direction,
          asset: o.asset,
          network: o.network,
          amount: normalizeAmount(this.values().amount),
        }),
      );
      this.operationKey = newOperationKey();
      this.pinForm.reset({ pin: '' });
      this.pinError.set(null);
      this.step.set('confirm');
    } catch (err) {
      const e = toApiError(err);
      this.snackbar.error(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.busy.set(false);
    }
  }

  async submit(): Promise<void> {
    const o = this.offer();
    const q = this.quote();
    if (!o || !q) return;
    const pin = this.pinForm.getRawValue().pin;
    if (this.direction === 'WITHDRAWAL' && !new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) {
      this.pinError.set(`Saisissez votre code PIN à ${PIN_LENGTH} chiffres.`);
      return;
    }
    this.pinError.set(null);
    this.busy.set(true);
    const base = {
      asset: o.asset,
      network: o.network,
      amount: q.amount,
      idempotencyKey: this.operationKey,
    };
    const note = this.values().note.trim();
    try {
      const op =
        this.direction === 'DEPOSIT'
          ? await this.api.cryptoDeposit(base)
          : await this.api.cryptoWithdrawal({
              ...base,
              address: this.address(),
              pin,
              ...(note ? { note } : {}),
            });
      this.show(op);
      if (op.status === 'PENDING') this.startPolling(op.id);
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'TRANSFER_PIN_INVALID' || e.code === 'TRANSFER_PIN_LOCKED') {
        this.pinError.set(e.message);
        this.pinForm.controls.pin.setValue('');
      } else {
        this.snackbar.error(Object.values(e.fields)[0] ?? e.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  async copyAddress(): Promise<void> {
    const address = this.operation()?.crypto?.address;
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      this.snackbar.success('Adresse copiée.');
    } catch {
      this.snackbar.error('Copie impossible sur cet appareil.');
    }
  }

  private show(op: MobileMoneyOperationDto): void {
    this.operation.set(op);
    this.step.set(op.status === 'PENDING' ? 'waiting' : 'done');
    if (op.status !== 'PENDING') void this.loadWallets();
  }

  private startPolling(id: string): void {
    this.stopPolling();
    this.timer = setInterval(() => {
      void this.api
        .mobileMoneyOperation(id)
        .then((op) => {
          if (op.status !== 'PENDING') this.stopPolling();
          this.show(op);
        })
        .catch(() => undefined);
    }, CRYPTO_POLL_MS);
  }

  private stopPolling(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  again(): void {
    this.stopPolling();
    this.operation.set(null);
    this.quote.set(null);
    this.submitted.set(false);
    this.form.patchValue({ amount: '', address: '', note: '' });
    this.step.set('form');
  }
}
