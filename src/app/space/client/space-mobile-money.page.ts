import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  InjectionToken,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { OnInit } from '@angular/core';
import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  HOME_COUNTRY,
  HOME_NETWORK_OPERATORS,
  HOME_USD_COUNTRY,
  HOSTED_CURRENCY,
  MOBILE_MONEY_OPERATOR_LABELS,
  PARTNER_CURRENCY,
  PARTNER_METHOD_LABELS,
  PARTNER_OPERATORS,
  PIN_LENGTH,
  formatMoney,
  formatNumber,
  formatPhone,
  normalizePhone,
  operatorFromPhone,
  partnerCountry,
} from '../../domain';
import type {
  MobileMoneyAvailabilityDto,
  MobileMoneyCountryDto,
  MobileMoneyNetworkDto,
  MobileMoneyOperationDto,
  MobileMoneyQuoteDto,
  PartnerMethod,
  PartnerOperator,
  WalletDto,
} from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { SpaceApiService } from '../../core/space/space-api.service';
import { SpaceStore } from '../../core/space/space.store';
import { congoPhone } from '../../core/util/pin-validator';
import {
  amountError,
  newOperationKey,
  normalizeAmount,
} from '../../admin/transactions/transactions-display';
import { IconComponent } from '../../shared/ui/icon.component';
import { ProgressTrackComponent } from '../../shared/ui/progress-track.component';
import type { ProgressState, ProgressStep } from '../../shared/ui/progress-track.component';
import type { MethodInfo } from './payment-method.ui';
import { NetworkPickerComponent } from './network.ui';
import { WalletPickerComponent } from './wallet.ui';
import type { WalletChoice } from './wallet.ui';
import type { NetworkChoice } from './network.ui';
import {
  CountryBadgeComponent,
  CountrySelectComponent,
  METHOD_META,
  PaymentMethodIconComponent,
  PaymentMethodPickerComponent,
} from './payment-method.ui';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { spaceMoney } from '../space-display';

export type MobileMoneyDirection = 'DEPOSIT' | 'WITHDRAWAL';
type Step = 'country' | 'method' | 'form' | 'confirm' | 'waiting' | 'done';

/** Intervalle de suivi d'une opération en attente. */
export const MOBILE_MONEY_POLL_MS = 4000;

/** Ouverture de la page de paiement du partenaire (carte, crypto), dans le même onglet. */
export const OPEN_PAYMENT_PAGE = new InjectionToken<(url: string) => void>('OPEN_PAYMENT_PAGE', {
  providedIn: 'root',
  factory: () => (url: string) => window.location.assign(url),
});

/** Conseils d'un ajout par carte ou en crypto (D46). */
const HOSTED_TIPS = [
  'Le paiement se fait en dollars (USD) sur la page sécurisée de notre partenaire SasPay.',
  'Votre portefeuille en dollars est crédité dès la confirmation du paiement.',
  'Les frais éventuels de KinPay sont retenus sur le montant crédité.',
  'Après le paiement, vous revenez automatiquement sur KinPay Cash.',
];

/** Unité affichée d'une devise : « FC », « $ », sinon son code (XOF, KES…). */
function unitOf(currency: string): string {
  return currency === 'CDF' ? 'FC' : currency === 'USD' ? '$' : currency;
}

/** Portefeuilles proposés au client (D47). */
/** « +243814452010 » → « 81 445 2010 » : l'indicatif est affiché devant le champ. */
function localPhone(e164: string): string {
  const m = /^\+243(\d{2})(\d{3})(\d{4})$/.exec(e164);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : e164;
}

const WALLET_NAMES: Record<string, string> = {
  CDF: 'Franc congolais',
  USD: 'Dollar américain',
  EUR: 'Euro',
};

/** Symbole d'une devise dont le client n'a pas encore de portefeuille. */
const WALLET_SYMBOLS: Record<string, string> = { CDF: 'FC', USD: '$', EUR: '€' };

/** Montants proposés en un clic, par devise (bornés par le plafond de recette). */
const QUICK_AMOUNTS: Record<string, string[]> = {
  CDF: ['1000', '5000', '10000', '25000', '50000'],
  USD: ['1', '5', '10', '20', '50'],
};

interface Copy {
  icon: 'arrow-down' | 'arrow-up';
  title: string;
  subtitle: string;
  phoneLabel: string;
  confirmTitle: string;
  totalLabel: string;
  submit: string;
  waiting: string;
  success: string;
  failure: string;
  tips: string[];
}

const COPY: Record<MobileMoneyDirection, Copy> = {
  DEPOSIT: {
    icon: 'arrow-down',
    title: 'Ajouter de l’argent',
    subtitle: 'Depuis votre compte M-Pesa, Orange Money ou Airtel Money.',
    phoneLabel: 'Numéro mobile money à débiter',
    confirmTitle: 'Vérifiez avant de payer',
    totalLabel: 'Crédité sur votre compte',
    submit: 'Payer',
    waiting:
      'Une demande de paiement a été envoyée sur ce téléphone. Validez-la avec votre code secret mobile money.',
    success: 'Argent ajouté',
    failure: 'Paiement non abouti',
    tips: [
      'Vous payez exactement le montant saisi ; les frais KinPay sont retenus sur le montant crédité.',
      'Gardez votre téléphone à portée de main : la demande expire après quelques minutes.',
      'Vous pouvez quitter cette page : votre compte est crédité dès la confirmation.',
    ],
  },
  WITHDRAWAL: {
    icon: 'arrow-up',
    title: 'Envoyer vers mobile money',
    subtitle: 'Envoyez de l’argent vers un numéro M-Pesa, Orange Money ou Airtel Money.',
    phoneLabel: 'Numéro mobile money du bénéficiaire',
    confirmTitle: 'Vérifiez avant d’envoyer',
    totalLabel: 'Total débité',
    submit: 'Envoyer',
    waiting: 'Votre compte a été débité. L’opérateur traite le paiement vers ce numéro.',
    success: 'Envoi effectué',
    failure: 'Envoi non abouti',
    tips: [
      'Le bénéficiaire reçoit le montant exact ; les frais sont à votre charge.',
      'Vérifiez bien le numéro : un envoi réussi ne peut pas être annulé.',
      'En cas d’échec, votre compte est remboursé automatiquement, frais compris.',
      'Chaque envoi se confirme avec votre code PIN.',
    ],
  },
};

/**
 * Mobile money par le partenaire de paiement SasPay (D45) : « Ajouter de l'argent » (dépôt poussé
 * sur le téléphone) et « Vers mobile money » (retrait, code PIN). Saisie, vérification des frais,
 * puis suivi de l'opération jusqu'à son issue. Le sens vient de la route (data.direction).
 */
@Component({
  selector: 'kp-space-mobile-money-page',
  imports: [
    NgTemplateOutlet,
    CountryBadgeComponent,
    CountrySelectComponent,
    NetworkPickerComponent,
    WalletPickerComponent,
    ReactiveFormsModule,
    RouterLink,
    IconComponent,
    PageHeaderComponent,
    PasswordToggleComponent,
    PaymentMethodIconComponent,
    PaymentMethodPickerComponent,
    ProgressTrackComponent,
    SpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header [icon]="copy.icon" [title]="title" [subtitle]="subtitle()" />

    <div class="page-body">
      <div class="page-split">
        <div class="page-split__main">
          @if (!availability()) {
            <section class="card mm__loading"><kp-spinner /></section>
          } @else if (unavailable()) {
            <section class="card mm__off">
              <span class="mm__off-icon" aria-hidden="true"
                ><kp-icon name="clock" [size]="26"
              /></span>
              <h2 class="card__title">Service momentanément indisponible</h2>
              <p>
                {{ fixedMethod === 'CRYPTO' ? 'Le dépôt en crypto' : 'Le mobile money' }}
                n’est pas disponible pour le moment. Réessayez plus tard.
              </p>
              <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
            </section>
          } @else {
            <section class="card mm__stepper">
              <kp-progress-track
                label="Étapes"
                [steps]="stepper()"
                [pulse]="step() === 'waiting'"
              />
            </section>
            <ng-template #countryChosen>
              <div class="mm__chosen">
                <kp-country-badge [code]="country()" />
                <span class="mm__chosen-text">
                  <strong>{{ countryInfo()?.name }}</strong>
                  <small>{{ countryHint() }}</small>
                </span>
                <button
                  type="button"
                  class="btn btn--secondary btn--sm"
                  (click)="step.set('country')"
                >
                  Changer
                </button>
              </div>
            </ng-template>
            @switch (step()) {
              @case ('country') {
                <section class="card">
                  <div class="card__head">
                    <h2 class="card__title">{{ countryTitle }}</h2>
                  </div>
                  <div class="field">
                    <span class="field__label" id="mm-country-label">Pays</span>
                    <kp-country-select
                      [countries]="countries()"
                      [selected]="country()"
                      labelledBy="mm-country-label"
                      (selectedChange)="setCountry($event)"
                    />
                  </div>
                  <div class="mm__actions">
                    <button type="button" class="btn btn--primary" (click)="chooseCountry()">
                      Continuer
                    </button>
                  </div>
                </section>
              }

              @case ('method') {
                <section class="card">
                  <div class="card__head">
                    <h2 class="card__title" id="mm-method-label">Comment voulez-vous payer ?</h2>
                  </div>
                  @if (hasCountries()) {
                    <ng-container [ngTemplateOutlet]="countryChosen" />
                  }
                  <kp-payment-method-picker
                    [methods]="methods()"
                    [selected]="method()"
                    [overrides]="methodOverrides()"
                    labelledBy="mm-method-label"
                    (selectedChange)="chooseMethod($event)"
                  />
                </section>
              }

              @case ('form') {
                <section class="card">
                  <div class="card__head">
                    <h2 class="card__title">{{ formTitle() }}</h2>
                  </div>
                  @if (choosing()) {
                    <div class="mm__chosen">
                      <kp-payment-method-icon [method]="method()" [size]="18" />
                      <span class="mm__chosen-text">
                        <strong>{{ methodLabel(method()) }}</strong>
                        <small>{{ chosenHint() }}</small>
                      </span>
                      <button
                        type="button"
                        class="btn btn--secondary btn--sm"
                        (click)="step.set('method')"
                      >
                        Changer
                      </button>
                    </div>
                  } @else if (hasCountries()) {
                    <ng-container [ngTemplateOutlet]="countryChosen" />
                  }
                  <form
                    class="mm__form mm__grid"
                    [formGroup]="form"
                    (ngSubmit)="continue()"
                    novalidate
                  >
                    @if (!hosted()) {
                      @if (walletOptions().length > 0) {
                        <div class="field mm__wide">
                          <span class="field__label" id="mm-wallet-label">{{
                            direction === 'DEPOSIT'
                              ? 'Portefeuille à créditer'
                              : 'Portefeuille à débiter'
                          }}</span>
                          <kp-wallet-picker
                            [options]="walletOptions()"
                            [selected]="currency()"
                            labelledBy="mm-wallet-label"
                            (selectedChange)="setWallet($event)"
                          />
                        </div>
                      }
                      <div class="field">
                        <label for="mm-phone" class="field__label">{{ copy.phoneLabel }}</label>
                        <div class="phone-field">
                          <span class="phone-field__dial" aria-hidden="true">
                            <kp-country-badge [code]="country()" [size]="22" />
                            {{ dialCode() }}
                          </span>
                          <input
                            id="mm-phone"
                            type="tel"
                            inputmode="tel"
                            class="input"
                            formControlName="phone"
                            autocomplete="off"
                            aria-describedby="mm-phone-dial"
                            [placeholder]="foreign() ? 'Numéro sans l’indicatif' : '81 234 5678'"
                            (input)="detectOperator()"
                            [attr.aria-invalid]="
                              form.controls.phone.invalid && form.controls.phone.touched
                            "
                          />
                        </div>
                        <span id="mm-phone-dial" class="visually-hidden"
                          >Indicatif {{ dialCode() }}</span
                        >
                        @if (form.controls.phone.touched && form.controls.phone.errors; as e) {
                          <span class="field__error">{{
                            e['phone'] ?? 'Indiquez le numéro.'
                          }}</span>
                        }
                      </div>

                      <div class="field mm__wide">
                        <span class="field__label" id="mm-network-label">{{
                          foreign() ? 'Réseau' : 'Opérateur'
                        }}</span>
                        <kp-network-picker
                          [options]="networkChoices()"
                          [selected]="networkValue()"
                          labelledBy="mm-network-label"
                          (selectedChange)="chooseNetwork($event)"
                        />
                        @if (networkControl().touched && networkControl().invalid) {
                          <span class="field__error">{{
                            foreign() ? 'Choisissez le réseau.' : 'Choisissez l’opérateur.'
                          }}</span>
                        }
                      </div>
                    }

                    <div class="field mm__wide">
                      <label for="mm-amount" class="field__label"
                        >Montant ({{ unit(localCurrency()) }})</label
                      >
                      <div class="mm__amount">
                        <input
                          id="mm-amount"
                          type="text"
                          inputmode="decimal"
                          class="input mm__amount-input tabular"
                          formControlName="amount"
                          autocomplete="off"
                          placeholder="0"
                          [attr.aria-invalid]="
                            form.controls.amount.invalid && form.controls.amount.touched
                          "
                        />
                        <span class="mm__amount-unit" aria-hidden="true">{{
                          localCurrency() === 'CDF' ? 'FC' : localCurrency()
                        }}</span>
                      </div>
                      @if (presets().length) {
                        <div class="mm__presets" role="group" aria-label="Montants rapides">
                          @for (p of presets(); track p) {
                            <button
                              type="button"
                              class="mm__preset tabular"
                              [class.is-selected]="form.controls.amount.value === p"
                              (click)="setAmount(p)"
                            >
                              {{ money(p, currency()) }}
                            </button>
                          }
                        </div>
                      }
                      @if (
                        form.controls.amount.touched && form.controls.amount.errors?.['amount'];
                        as m
                      ) {
                        <span class="field__error">{{ m }}</span>
                      } @else if (wallet(); as w) {
                        <span class="field__hint"
                          >Solde : {{ money(w.balance, w.currency, w.symbol) }}
                          @if (converted()) {
                            · converti au cours KinPay
                          }
                        </span>
                      }
                    </div>

                    @if (direction === 'WITHDRAWAL') {
                      <div class="field mm__wide">
                        <label for="mm-note" class="field__label">Note (facultatif)</label>
                        <input
                          id="mm-note"
                          type="text"
                          class="input"
                          formControlName="note"
                          maxlength="140"
                          placeholder="Par exemple : frais de scolarité"
                        />
                      </div>
                    }

                    <div class="mm__wide mm__submit">
                      <button
                        type="submit"
                        class="btn btn--primary"
                        [disabled]="busy()"
                        [attr.aria-busy]="busy() || null"
                      >
                        @if (busy()) {
                          <kp-spinner />
                        }
                        Continuer
                      </button>
                      @if (previousStep(); as previous) {
                        <button
                          type="button"
                          class="btn btn--secondary"
                          (click)="step.set(previous)"
                        >
                          Retour
                        </button>
                      }
                    </div>
                  </form>
                </section>
              }

              @case ('confirm') {
                @if (quote(); as q) {
                  <section class="card">
                    <div class="card__head">
                      <h2 class="card__title">{{ copy.confirmTitle }}</h2>
                    </div>
                    <div class="mm__confirm">
                      <div class="mm__receipt">
                        <div class="mm__hero">
                          <kp-payment-method-icon [method]="method()" />
                          <div>
                            <span class="mm__hero-label">{{
                              direction === 'DEPOSIT' ? 'Vous payez' : 'Vous envoyez'
                            }}</span>
                            <strong class="mm__hero-amount tabular">{{
                              money(request().amount, request().localCurrency)
                            }}</strong>
                          </div>
                        </div>
                        <dl class="mm__kv">
                          @if (hosted()) {
                            <div>
                              <dt>Moyen de paiement</dt>
                              <dd>{{ methodLabel(method()) }}</dd>
                            </div>
                          } @else {
                            <div class="mm__to">
                              <dt>Numéro</dt>
                              <dd>
                                <strong>{{ phone(request().phone) }}</strong>
                                <span>{{ requestNetwork() }}</span>
                              </dd>
                            </div>
                            @if (request().country !== homeCountry) {
                              <div>
                                <dt>Pays</dt>
                                <dd>{{ countryName(request().country) }}</dd>
                              </div>
                            }
                          }
                          <div>
                            <dt>
                              {{ direction === 'DEPOSIT' ? 'Montant payé' : 'Montant envoyé' }}
                            </dt>
                            <dd class="tabular">
                              {{ money(request().amount, request().localCurrency) }}
                            </dd>
                          </div>
                          <div>
                            <dt>Frais KinPay</dt>
                            <dd class="tabular">{{ feeText(q) }}</dd>
                          </div>
                          @if (
                            rateText(q.rate, request().localCurrency, request().currency);
                            as r
                          ) {
                            <div>
                              <dt>Taux KinPay</dt>
                              <dd class="tabular">{{ r }}</dd>
                            </div>
                          }
                          <div class="mm__total">
                            <dt>{{ copy.totalLabel }}</dt>
                            <dd class="tabular">{{ total(q) }}</dd>
                          </div>
                          @if (request().note) {
                            <div>
                              <dt>Note</dt>
                              <dd>{{ request().note }}</dd>
                            </div>
                          }
                        </dl>
                      </div>

                      <form class="mm__form" [formGroup]="pinForm" (ngSubmit)="submit()" novalidate>
                        @if (direction === 'WITHDRAWAL') {
                          <div class="field mm__pin">
                            <label for="mm-pin" class="field__label">Votre code PIN</label>
                            <div class="password-field">
                              <input
                                #pinInput
                                id="mm-pin"
                                type="password"
                                inputmode="numeric"
                                [attr.maxlength]="pinLength"
                                class="input"
                                formControlName="pin"
                                autocomplete="off"
                                [attr.aria-invalid]="!!pinError() || null"
                              />
                              <kp-password-toggle [field]="pinInput" />
                            </div>
                            @if (pinError(); as e) {
                              <span class="field__error">{{ e }}</span>
                            }
                          </div>
                        } @else if (hosted()) {
                          <p class="mm__note">
                            Après « Payer », vous êtes dirigé vers la page de paiement sécurisée de
                            notre partenaire SasPay, puis ramené sur KinPay Cash.
                          </p>
                        } @else {
                          @if (request().otpRequired) {
                            <div class="field mm__pin">
                              <label for="mm-otp" class="field__label">Code de paiement</label>
                              <input
                                id="mm-otp"
                                type="text"
                                inputmode="numeric"
                                class="input"
                                formControlName="otp"
                                autocomplete="one-time-code"
                                [attr.aria-invalid]="!!pinError() || null"
                              />
                              <span class="field__hint">{{ otpHelp() }}</span>
                              @if (pinError(); as e) {
                                <span class="field__error">{{ e }}</span>
                              }
                            </div>
                          }
                          <p class="mm__note">
                            Après « Payer », une demande de paiement arrive sur le
                            {{ phone(request().phone) }}. Gardez ce téléphone à portée de main.
                          </p>
                        }
                        <div class="mm__actions">
                          <button
                            type="submit"
                            class="btn btn--primary"
                            [disabled]="busy()"
                            [attr.aria-busy]="busy() || null"
                          >
                            @if (busy()) {
                              <kp-spinner />
                            }
                            {{ copy.submit }}
                            {{ money(request().amount, request().localCurrency) }}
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
                    </div>
                  </section>
                }
              }

              @case ('waiting') {
                @if (operation(); as op) {
                  <section class="card mm__state" aria-live="polite">
                    <span class="mm__state-icon mm__state-icon--wait" aria-hidden="true"
                      ><kp-spinner
                    /></span>
                    <h2 class="mm__state-title">En attente de confirmation</h2>
                    <p class="mm__state-amount tabular">{{ paid(op) }}</p>
                    <p class="mm__state-to">{{ means(op) }}</p>
                    <p class="mm__state-text">{{ waitingText(op) }}</p>
                    @if (op.checkoutUrl) {
                      <a
                        class="btn btn--primary"
                        [href]="op.checkoutUrl"
                        [attr.target]="op.method === 'MOBILE_MONEY' ? '_blank' : null"
                        rel="noopener noreferrer"
                        >Ouvrir la page de paiement</a
                      >
                    }
                    <div class="mm__actions mm__actions--center">
                      <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
                    </div>
                  </section>
                }
              }

              @case ('done') {
                @if (operation(); as op) {
                  <section class="card mm__state" aria-live="polite">
                    @if (op.status === 'SUCCESS') {
                      <span class="mm__state-icon mm__state-icon--ok" aria-hidden="true"
                        ><kp-icon name="check" [size]="28"
                      /></span>
                      <h2 class="mm__state-title">{{ copy.success }}</h2>
                    } @else {
                      <span class="mm__state-icon mm__state-icon--ko" aria-hidden="true"
                        ><kp-icon name="alert" [size]="28"
                      /></span>
                      <h2 class="mm__state-title">{{ copy.failure }}</h2>
                    }
                    <p class="mm__state-amount tabular">{{ paid(op) }}</p>
                    <p class="mm__state-to">{{ means(op) }}</p>
                    @if (op.status === 'FAILED') {
                      <p class="mm__reason" role="status">
                        <kp-icon name="alert" [size]="18" />
                        <span
                          >{{ op.failureReason ?? 'L’opération n’a pas abouti.' }}
                          @if (direction === 'WITHDRAWAL' && op.transactionId) {
                            Votre compte a été remboursé.
                          }
                        </span>
                      </p>
                    }
                    <dl
                      class="mm__kv mm__kv--receipt"
                      [class.is-empty]="!op.transactionRef && op.status !== 'SUCCESS'"
                    >
                      @if (op.transactionRef) {
                        <div>
                          <dt>Référence</dt>
                          <dd>{{ op.transactionRef }}</dd>
                        </div>
                      }
                      @if (op.status === 'SUCCESS') {
                        <div>
                          <dt>Frais</dt>
                          <dd class="tabular">{{ money(op.fee, op.currency) }}</dd>
                        </div>
                        @if (rateText(op.rate, op.localCurrency, op.currency); as r) {
                          <div>
                            <dt>Taux KinPay</dt>
                            <dd class="tabular">{{ r }}</dd>
                          </div>
                        }
                        <div>
                          <dt>{{ copy.totalLabel }}</dt>
                          <dd class="tabular">{{ money(op.accountAmount, op.currency) }}</dd>
                        </div>
                      }
                    </dl>
                    <div class="mm__actions mm__actions--center">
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
        </div>

        <aside class="page-split__side" aria-label="Informations">
          @if (wallet(); as w) {
            <section class="mm__wallet" [class.mm__wallet--usd]="w.currency === 'USD'">
              <h2 class="mm__wallet-title">
                Mon solde en
                {{
                  w.currency === 'USD' ? 'dollars' : w.currency === 'CDF' ? 'francs' : w.currency
                }}
              </h2>
              <p class="mm__wallet-balance tabular">
                {{ money(w.balance, w.currency, w.symbol) }}
              </p>
              <span class="mm__wallet-wave" aria-hidden="true"></span>
            </section>
          }
          <section class="card">
            <h2 class="card__title mm__side-title">Bon à savoir</h2>
            <ul class="mm__tips">
              @for (t of tips(); track t) {
                <li>
                  <span class="mm__tip-icon"><kp-icon name="check" [size]="12" [stroke]="3" /></span
                  >{{ t }}
                </li>
              }
            </ul>
            @if (testMax(); as max) {
              <p class="mm__test">
                <kp-icon name="alert" [size]="16" />
                <span
                  >Recette : opérations réelles, {{ money(max, currency()) }} au plus par
                  opération.</span
                >
              </p>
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
    .mm__loading {
      display: flex;
      justify-content: center;
      padding: 40px;
    }
    .mm__off,
    .mm__state {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .mm__off p {
      color: var(--text-muted);
      margin-bottom: 8px;
    }
    .mm__off-icon {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--warning-bg);
      color: var(--warning-text);
    }
    .mm__form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .mm__form.mm__grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px 20px;
      align-items: start;
    }
    .mm__wide {
      grid-column: 1 / -1;
    }
    .mm__confirm {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 24px 40px;
      align-items: start;
    }
    .mm__kv {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .mm__kv > div {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      font-size: 14px;
    }
    .mm__kv dt {
      color: var(--text-muted);
    }
    .mm__kv dd {
      margin: 0;
      font-weight: 600;
      text-align: right;
    }
    .mm__to dd {
      display: flex;
      flex-direction: column;
    }
    .mm__to dd span {
      font-weight: 400;
      font-size: 13px;
      color: var(--text-muted);
    }
    .mm__note {
      font-size: 14px;
      color: var(--text-body);
      line-height: 1.5;
    }
    .mm__pin {
      max-width: 340px;
    }
    .mm__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .mm__actions--center {
      justify-content: center;
      margin-top: 8px;
    }
    .mm__state-icon {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 6px;
    }
    .mm__state-icon--ok {
      color: var(--success-text);
      background: var(--success-bg);
    }
    .mm__state-icon--ko {
      color: var(--danger-text);
      background: var(--danger-bg);
    }
    .mm__state-icon--wait {
      color: var(--primary);
      background: var(--primary-soft);
    }
    .mm__state-title {
      font-size: 20px;
      font-weight: 700;
    }
    .mm__state-amount {
      font-size: 28px;
      font-weight: 700;
    }
    .mm__state-text {
      max-width: 440px;
      color: var(--text-body);
      line-height: 1.5;
    }
    .mm__state-to {
      color: var(--text-muted);
      margin-bottom: 8px;
    }
    .mm__side-title {
      margin-bottom: 12px;
    }
    .mm__stepper {
      padding-top: 14px;
      padding-bottom: 14px;
    }
    .mm__chosen {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 20px;
      padding: 10px 12px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 12px;
    }
    .mm__chosen-text {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      line-height: 1.3;
    }
    .mm__chosen-text small {
      font-size: 12.5px;
      color: var(--text-muted);
    }
    // Montant
    .mm__amount {
      position: relative;
    }
    .mm__amount-input {
      height: 56px;
      padding-right: 64px;
      font-size: 22px;
      font-weight: 700;
    }
    .mm__amount-unit {
      position: absolute;
      right: 16px;
      top: 50%;
      transform: translateY(-50%);
      font-size: 14px;
      font-weight: 700;
      color: var(--text-muted);
      pointer-events: none;
    }
    .mm__presets {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 10px 0 2px;
    }
    .mm__preset {
      padding: 6px 13px;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      color: var(--text-body);
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: var(--radius-pill);
      cursor: pointer;
      transition: 0.15s;
    }
    .mm__preset:hover {
      border-color: var(--primary);
      color: var(--primary);
    }
    .mm__preset.is-selected {
      color: #ffffff;
      background: var(--primary);
      border-color: var(--primary);
    }
    .mm__submit {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .mm__submit .btn--primary {
      min-width: 200px;
    }

    // Vérification : reçu
    .mm__receipt {
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
    }
    .mm__hero {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 16px 18px;
      background: var(--bg);
      border-bottom: 1px dashed var(--border);
    }
    .mm__hero > div {
      display: flex;
      flex-direction: column;
    }
    .mm__hero-label {
      font-size: 13px;
      color: var(--text-muted);
    }
    .mm__hero-amount {
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .mm__receipt .mm__kv {
      padding: 16px 18px;
    }
    .mm__total {
      margin: 4px -10px 0;
      padding: 10px;
      border-radius: 10px;
      background: var(--primary-soft);
      font-size: 15px !important;
    }
    .mm__total dt {
      color: var(--text) !important;
      font-weight: 600;
    }

    // Issue
    .mm__reason {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      max-width: 460px;
      margin: 4px 0;
      padding: 12px 14px;
      text-align: left;
      font-size: 14px;
      line-height: 1.45;
      color: var(--danger-text);
      background: var(--danger-bg);
      border: 1px solid var(--danger-border);
      border-radius: 12px;
    }
    .mm__reason kp-icon {
      flex: none;
      margin-top: 1px;
    }
    .mm__kv--receipt {
      width: 100%;
      max-width: 380px;
      padding: 14px 16px;
      text-align: left;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 12px;
    }
    .mm__kv--receipt.is-empty {
      display: none;
    }

    // Colonne latérale
    .mm__wallet {
      position: relative;
      overflow: hidden;
      isolation: isolate;
      padding: 18px 20px 30px;
      border-radius: 18px;
      color: #ffffff;
      background: linear-gradient(135deg, #2f6df0 0%, #1a4fc4 50%, #102f86 100%);
      box-shadow: 0 8px 22px rgba(11, 31, 68, 0.16);
    }
    .mm__wallet--usd {
      background: linear-gradient(135deg, #0f8f9c 0%, #0a6f80 50%, #084f63 100%);
    }
    .mm__wallet::after {
      content: '';
      position: absolute;
      z-index: -1;
      right: -40px;
      top: -40px;
      width: 140px;
      height: 140px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.08);
    }
    .mm__wallet-wave {
      position: absolute;
      z-index: -1;
      left: 0;
      right: 0;
      bottom: 0;
      height: 48px;
      background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 56' preserveAspectRatio='none'%3E%3Cpath d='M0 34 C 70 14 130 50 200 32 S 330 12 400 30 V56 H0Z' fill='%23ffffff' fill-opacity='0.07'/%3E%3Cpath d='M0 44 C 80 28 150 58 230 42 S 350 30 400 40' fill='none' stroke='%23ffffff' stroke-opacity='0.16' stroke-width='1.5'/%3E%3C/svg%3E")
        no-repeat bottom / 100% 100%;
    }
    .mm__wallet-title {
      margin: 0 0 6px;
      font-size: 13.5px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.85);
    }
    .mm__wallet-balance {
      margin: 0;
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.01em;
      overflow-wrap: anywhere;
    }
    .mm__tips {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: 13.5px;
      line-height: 1.45;
      color: var(--text-body);
    }
    .mm__tips li {
      display: flex;
      gap: 10px;
    }
    .mm__tip-icon {
      flex: none;
      width: 18px;
      height: 18px;
      margin-top: 1px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--success-text);
      background: var(--success-bg);
    }
    .mm__test {
      display: flex;
      gap: 8px;
      margin: 14px 0 0;
      padding: 10px 12px;
      font-size: 13px;
      line-height: 1.45;
      color: var(--warning-text);
      background: var(--warning-bg);
      border: 1px solid var(--warning-border);
      border-radius: 10px;
    }
    .mm__test kp-icon {
      flex: none;
      margin-top: 1px;
    }
    @media (max-width: 640px) {
      .mm__form.mm__grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .mm__submit .btn {
        width: 100%;
      }
    }
  `,
})
export class SpaceMobileMoneyPage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly store = inject(SpaceStore);
  private readonly snackbar = inject(SnackbarService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly openPage = inject(OPEN_PAYMENT_PAGE);
  private readonly router = inject(Router);

  readonly direction: MobileMoneyDirection =
    this.routeData('direction') === 'WITHDRAWAL' ? 'WITHDRAWAL' : 'DEPOSIT';
  readonly copy = COPY[this.direction];
  /** Moyen imposé par la rubrique (Mobile money, Crypto money) ; null = au choix (« Ajouter »). */
  readonly fixedMethod = (this.routeData('method') as PartnerMethod | undefined) ?? null;
  readonly title =
    this.fixedMethod === 'CRYPTO'
      ? 'Ajouter de l’argent en crypto'
      : this.fixedMethod === 'MOBILE_MONEY'
        ? 'Ajouter de l’argent par mobile money'
        : this.copy.title;
  readonly home = this.store.home;
  readonly pinLength = PIN_LENGTH;
  readonly money = spaceMoney;
  readonly operators = PARTNER_OPERATORS;
  readonly homeCountry = HOME_COUNTRY;
  readonly unit = unitOf;

  readonly availability = signal<MobileMoneyAvailabilityDto | null>(null);
  readonly wallets = signal<WalletDto[]>([]);
  /** Mobile money (CDF), carte bancaire ou crypto (USD, ajout d'argent seulement — D46). */
  readonly method = signal<PartnerMethod>(this.fixedMethod ?? 'MOBILE_MONEY');
  readonly hosted = computed(() => this.method() !== 'MOBILE_MONEY');
  /** Pays du mobile money (D47) : RD Congo par défaut. */
  readonly country = signal<string>(HOME_COUNTRY);
  /** Pays et réseaux ouverts chez le partenaire dans le sens de l'opération (D47). */
  readonly countries = computed<MobileMoneyCountryDto[]>(() =>
    (this.availability()?.countries ?? [])
      .map((c) => ({ ...c, networks: c.networks.filter((n) => this.open(n)) }))
      .filter((c) => c.code === HOME_COUNTRY || c.networks.length > 0),
  );
  /** Plusieurs pays ouverts : le pays se choisit à la première étape (D47). */
  readonly hasCountries = computed(
    () => (this.fixedMethod ?? 'MOBILE_MONEY') === 'MOBILE_MONEY' && this.countries().length > 1,
  );
  /** Service fermé, ou moyen de la rubrique non activé chez le partenaire. */
  readonly unavailable = computed(() => {
    const a = this.availability();
    if (!a?.enabled) return true;
    const m = this.fixedMethod;
    return !!m && m !== 'MOBILE_MONEY' && !(a.hosted?.methods ?? []).includes(m);
  });
  readonly countryTitle =
    this.direction === 'DEPOSIT'
      ? 'Dans quel pays est votre compte mobile money ?'
      : 'Vers quel pays envoyez-vous ?';
  /** « FC · M-Pesa (Vodacom), Orange Money, Airtel Money ». */
  readonly countryHint = computed(() => {
    const c = this.countryInfo();
    return c ? `${unitOf(c.currency)} · ${c.networks.map((n) => n.name).join(', ')}` : '';
  });
  readonly countryInfo = computed<MobileMoneyCountryDto | null>(
    () => this.countries().find((c) => c.code === this.country()) ?? null,
  );
  readonly foreign = computed(() => !this.hosted() && this.country() !== HOME_COUNTRY);
  /** Devise du montant saisi : celle du pays (mobile money) ou le dollar (carte, crypto). */
  readonly localCurrency = computed(() =>
    this.hosted() ? HOSTED_CURRENCY : (this.countryInfo()?.currency ?? PARTNER_CURRENCY),
  );
  /** Portefeuille crédité ou débité, au choix du client pour le mobile money (D47). */
  readonly walletChoice = signal<string>(PARTNER_CURRENCY);
  /**
   * Portefeuilles proposés : toutes les monnaies convertibles pour un ajout (le portefeuille est
   * ouvert au besoin) ; pour un envoi, ceux que le client possède déjà.
   */
  readonly walletChoices = computed(() => {
    const all = (this.availability()?.walletCurrencies ?? []).filter((c) => {
      const w = this.wallets().find((x) => x.currency === c);
      return !w || w.currencyActive;
    });
    if (this.direction === 'DEPOSIT') return all;
    const held = all.filter((c) => this.wallets().some((w) => w.currency === c));
    return held.length ? held : all;
  });
  readonly walletOptions = computed<WalletChoice[]>(() =>
    this.walletChoices().map((code) => {
      const w = this.wallets().find((x) => x.currency === code);
      return {
        code,
        name: this.walletName(code),
        symbol: w?.symbol ?? WALLET_SYMBOLS[code] ?? code,
        balance: w ? this.money(w.balance, w.currency, w.symbol) : null,
      };
    }),
  );
  readonly currency = computed(() => (this.hosted() ? HOSTED_CURRENCY : this.walletChoice()));
  /** Montant converti au cours KinPay (devise du pays ≠ devise du portefeuille). */
  readonly converted = computed(() => this.localCurrency() !== this.currency());
  /** Mobile money d'un autre pays : ses réseaux et sa devise dans la liste des moyens. */
  readonly methodOverrides = computed<Partial<Record<PartnerMethod, MethodInfo>>>(() => {
    const c = this.countryInfo();
    if (!c || c.code === HOME_COUNTRY) return {};
    return {
      MOBILE_MONEY: {
        hint: `${c.name} · ${c.networks.map((n) => n.name).join(', ')}`,
        unit: c.currency,
      },
    };
  });
  readonly wallet = computed(
    () => this.wallets().find((w) => w.currency === this.currency()) ?? null,
  );
  readonly methods = computed<PartnerMethod[]>(() => {
    const a = this.availability();
    if (this.direction !== 'DEPOSIT' || !a?.enabled) return [];
    if (this.fixedMethod) return this.unavailable() ? [] : [this.fixedMethod];
    return ['MOBILE_MONEY', ...(a.hosted?.methods ?? [])];
  });
  readonly subtitle = computed(() => {
    if (this.fixedMethod === 'CRYPTO') {
      return 'Payez en cryptomonnaie ; votre portefeuille en dollars est crédité.';
    }
    const abroad = this.countries().length > 1;
    if (this.direction === 'WITHDRAWAL') {
      return abroad
        ? 'Envoyez de l’argent vers un numéro mobile money, en RD Congo ou dans un autre pays.'
        : this.copy.subtitle;
    }
    if (this.methods().length > 1) {
      return abroad
        ? 'Par mobile money (RD Congo et autres pays), carte bancaire ou crypto.'
        : 'Par mobile money (M-Pesa, Orange Money, Airtel Money), carte bancaire ou crypto.';
    }
    return abroad
      ? 'Depuis un compte mobile money, en RD Congo ou dans un autre pays.'
      : this.copy.subtitle;
  });
  readonly tips = computed(() => {
    if (this.hosted()) return HOSTED_TIPS;
    const local = this.localCurrency();
    let extra: string | null = null;
    if (this.converted()) {
      extra = `Le montant en ${unitOf(local)} est converti au cours KinPay vers votre portefeuille en ${unitOf(this.currency())}.`;
    } else if (this.direction === 'DEPOSIT') {
      extra =
        local === PARTNER_CURRENCY
          ? 'Le mobile money se fait en francs congolais (FC).'
          : `Le mobile money se fait en ${local}.`;
    }
    return extra ? [...this.copy.tips, extra] : this.copy.tips;
  });
  /** Plafond de recette, appliqué au montant côté portefeuille (CDF ou USD). */
  readonly testMax = computed(() => {
    const a = this.availability();
    const c = this.currency();
    if (c === HOSTED_CURRENCY) return a?.hosted?.testMaxAmount ?? null;
    return c === PARTNER_CURRENCY ? (a?.testMaxAmount ?? null) : null;
  });
  /** Montants rapides de la devise choisie, sans dépasser le plafond de recette. */
  readonly presets = computed(() => {
    if (this.converted()) return [];
    const max = this.testMax();
    const list = QUICK_AMOUNTS[this.currency()] ?? [];
    return max ? list.filter((p) => Number(p) <= Number(max)) : list;
  });
  readonly step = signal<Step>('form');
  /** Ajout d'argent avec plusieurs moyens : première étape = choix du moyen. */
  readonly choosing = computed(() => this.methods().length > 1);
  readonly formTitle = computed(() => {
    if (this.direction === 'WITHDRAWAL') return 'Bénéficiaire et montant';
    return this.hosted() ? 'Montant à payer' : 'Numéro et montant';
  });
  readonly chosenHint = computed(() => {
    const m = this.methodOverrides()[this.method()] ?? METHOD_META[this.method()];
    return `${m.hint} · ${m.unit}`;
  });
  /** Étapes du parcours, en tête de page. */
  /** Parcours : pays (plusieurs pays ouverts), moyen (plusieurs moyens), saisie, vérification, suivi. */
  readonly flow = computed<{ step: Step; label: string }[]>(() => {
    const deposit = this.direction === 'DEPOSIT';
    return [
      ...(this.hasCountries() ? [{ step: 'country' as const, label: 'Pays' }] : []),
      ...(this.choosing() ? [{ step: 'method' as const, label: 'Moyen' }] : []),
      { step: 'form', label: deposit ? 'Montant' : 'Bénéficiaire' },
      { step: 'confirm', label: 'Vérification' },
      { step: 'waiting', label: deposit ? 'Paiement' : 'Envoi' },
    ];
  });
  readonly firstStep = computed(() => this.flow()[0]!.step);
  /** Étape précédant la saisie (bouton « Retour »), s'il y en a une. */
  readonly previousStep = computed<Step | null>(() => {
    const flow = this.flow();
    const i = flow.findIndex((f) => f.step === 'form');
    return i > 0 ? flow[i - 1]!.step : null;
  });
  readonly stepper = computed<ProgressStep[]>(() => {
    const order = this.flow().map((f) => f.step);
    const labels = this.flow().map((f) => f.label);
    const step = this.step();
    const current = step === 'done' ? order.length - 1 : order.indexOf(step);
    const outcome = step === 'done' ? this.operation()?.status : null;
    return labels.map((label, i) => {
      let state: ProgressState = i < current ? 'done' : i === current ? 'current' : 'todo';
      if (i === current && outcome === 'SUCCESS') state = 'done';
      if (i === current && outcome === 'FAILED') state = 'failed';
      return { label, state };
    });
  });
  readonly busy = signal(false);
  readonly quote = signal<MobileMoneyQuoteDto | null>(null);
  readonly request = signal<{
    country: string;
    phone: string;
    operator: PartnerOperator;
    network: string;
    /** Code de paiement à générer avant de payer (Orange Côte d'Ivoire…). */
    otpRequired: boolean;
    otpInstructions: string | null;
    /** Devise du montant saisi (pays) et devise du portefeuille. */
    localCurrency: string;
    currency: string;
    amount: string;
    note: string;
  }>({
    country: HOME_COUNTRY,
    phone: '',
    operator: 'MPESA',
    network: '',
    otpRequired: false,
    otpInstructions: null,
    localCurrency: PARTNER_CURRENCY,
    currency: PARTNER_CURRENCY,
    amount: '0',
    note: '',
  });
  readonly operation = signal<MobileMoneyOperationDto | null>(null);
  readonly pinError = signal<string | null>(null);
  /** Clé d'opération : une par vérification, pour qu'un double clic ne crée qu'une opération. */
  private operationKey = '';
  private timer: ReturnType<typeof setInterval> | null = null;

  readonly form = this.fb.group({
    phone: ['', [Validators.required, (c: AbstractControl) => this.phoneValidator(c)]],
    // Opérateur en RD Congo, réseau ailleurs (D47)
    operator: ['', (c: AbstractControl) => (this.foreign() || c.value ? null : { required: true })],
    network: ['', (c: AbstractControl) => (!this.foreign() || c.value ? null : { required: true })],
    amount: ['', [(c: AbstractControl) => this.amountValidator(c)]],
    note: [''],
  });
  readonly pinForm = this.fb.group({ pin: [''], otp: [''] });

  constructor() {
    this.destroyRef.onDestroy(() => this.stopPolling());
  }

  private routeData(key: string): unknown {
    return this.route.snapshot.data?.[key];
  }

  ngOnInit(): void {
    // Retour depuis la page de paiement du partenaire : reprise du suivi de l'opération
    const returning = this.route.snapshot.queryParamMap?.get('operation');
    if (returning) void this.resume(returning);
    const me = this.store.me();
    if (this.direction === 'DEPOSIT' && me) {
      this.form.controls.phone.setValue(localPhone(me.phone));
      this.detectOperator();
    }
    void this.api
      .mobileMoneyAvailability()
      .then((a) => {
        this.availability.set(a);
        if (!a.walletCurrencies?.includes(this.walletChoice())) {
          this.walletChoice.set(a.walletCurrencies?.[0] ?? PARTNER_CURRENCY);
        }
        // Pays ou moyens à choisir : on commence par là (sauf retour de la page de paiement)
        if (this.step() === 'form') this.step.set(this.firstStep());
      })
      .catch(() =>
        this.availability.set({
          enabled: false,
          currency: 'CDF',
          countries: [],
          walletCurrencies: [],
          operators: [],
          testMaxAmount: null,
          hosted: { methods: [], currency: HOSTED_CURRENCY, testMaxAmount: null },
        }),
      );
    void this.loadWallet();
  }

  private async loadWallet(): Promise<void> {
    try {
      const { wallets } = await this.api.wallets();
      this.wallets.set(wallets);
    } catch {
      this.wallets.set([]);
    }
  }

  private async resume(id: string): Promise<void> {
    try {
      const op = await this.api.mobileMoneyOperation(id);
      this.method.set(op.method);
      if (op.method === 'MOBILE_MONEY') {
        this.country.set(op.country);
        this.walletChoice.set(op.currency);
      }
      this.show(op);
      if (op.status === 'PENDING') this.startPolling(op.id);
    } catch {
      // Opération introuvable : formulaire normal
    }
  }

  /** Numéro congolais, ou numéro du pays choisi (indicatif ajouté s'il manque). */
  private phoneValidator(control: AbstractControl): ValidationErrors | null {
    if (!this.foreign()) return congoPhone(control);
    const value = String(control.value ?? '').trim();
    if (!value) return null;
    const dial = this.countryInfo()?.dialCode ?? '+';
    const full = this.fullPhone(value);
    return /^\+\d{8,15}$/.test(full) && full.startsWith(dial)
      ? null
      : { phone: `Numéro invalide : indiquez le numéro sans l’indicatif ${dial}.` };
  }

  /** Numéro au format international : indicatif du pays ajouté s'il manque. */
  private fullPhone(value: string): string {
    if (!this.foreign()) return normalizePhone(value);
    const compact = value.replace(/[\s.()-]/g, '');
    if (compact.startsWith('+')) return compact;
    if (compact.startsWith('00')) return `+${compact.slice(2)}`;
    return `${this.countryInfo()?.dialCode ?? ''}${compact}`;
  }

  private amountValidator(control: AbstractControl): ValidationErrors | null {
    // Mobile money en unités entières ; carte et crypto en dollars, au centime près
    const problem = amountError(String(control.value ?? ''), this.hosted() ? 2 : 0);
    return problem ? { amount: problem } : null;
  }

  setMethod(m: PartnerMethod): void {
    this.method.set(m);
    this.quote.set(null);
    this.form.controls.amount.updateValueAndValidity();
  }

  methodLabel(m: PartnerMethod): string {
    return PARTNER_METHOD_LABELS[m];
  }

  setAmount(value: string): void {
    this.form.controls.amount.setValue(value);
    this.form.controls.amount.markAsTouched();
  }

  chooseMethod(m: PartnerMethod): void {
    // Crypto par Fondeka (D50) : sa propre page (crypto, réseau, facture)
    if (m === 'CRYPTO' && !this.fixedMethod) {
      void this.router.navigateByUrl(`${this.home()}/crypto/ajouter`);
      return;
    }
    this.setMethod(m);
    this.step.set('form');
  }

  /** Réseaux du pays choisi, ou opérateurs de RD Congo. */
  readonly networkChoices = computed<NetworkChoice[]>(() => {
    const info = this.countryInfo();
    if (this.foreign()) return (info?.networks ?? []).map((n) => ({ value: n.code, name: n.name }));
    // RD Congo : opérateurs dont le réseau est ouvert (tous si la liste n'est pas connue)
    const operators = info
      ? info.networks.map((n) => HOME_NETWORK_OPERATORS[n.code]).filter((o) => !!o)
      : [...PARTNER_OPERATORS];
    return operators.map((o) => ({ value: o!, name: this.operatorLabel(o!) }));
  });

  private open(n: MobileMoneyNetworkDto): boolean {
    return this.direction === 'DEPOSIT' ? n.deposit : n.withdrawal;
  }

  /** Réseau choisi dans le formulaire (RD Congo : celui de l'opérateur). */
  private chosenNetwork(): MobileMoneyNetworkDto | null {
    const f = this.form.controls;
    const code = this.foreign()
      ? f.network.value
      : Object.keys(HOME_NETWORK_OPERATORS).find(
          (k) => HOME_NETWORK_OPERATORS[k] === f.operator.value,
        );
    return this.countryInfo()?.networks.find((n) => n.code === code) ?? null;
  }

  otpHelp(): string {
    return (
      this.request().otpInstructions ??
      'Générez ce code sur votre téléphone, depuis le menu mobile money de votre opérateur.'
    );
  }

  /** Réseau (autre pays) ou opérateur (RD Congo) du formulaire. */
  networkControl() {
    return this.foreign() ? this.form.controls.network : this.form.controls.operator;
  }

  networkValue(): string {
    return this.networkControl().value;
  }

  chooseNetwork(value: string): void {
    const control = this.networkControl();
    control.setValue(value);
    control.markAsTouched();
  }

  chooseCountry(): void {
    this.step.set(this.choosing() ? 'method' : 'form');
  }

  /** Changement de pays : numéro, réseau et montant repartent de zéro. */
  setCountry(code: string): void {
    if (code === this.country()) return;
    this.country.set(code);
    this.quote.set(null);
    const f = this.form.controls;
    f.phone.reset('');
    f.operator.reset('');
    f.network.reset('');
    f.amount.reset('');
    const me = this.store.me();
    if (
      (code === HOME_COUNTRY || code === HOME_USD_COUNTRY) &&
      this.direction === 'DEPOSIT' &&
      me
    ) {
      f.phone.setValue(localPhone(me.phone));
      this.detectOperator();
    }
    // Portefeuille par défaut : francs en RD Congo, dollars ailleurs (s'il est proposé)
    const usd = code !== HOME_COUNTRY && this.walletChoices().includes(HOSTED_CURRENCY);
    this.setWallet(usd ? HOSTED_CURRENCY : PARTNER_CURRENCY);
  }

  setWallet(code: string): void {
    this.walletChoice.set(code);
    this.quote.set(null);
    this.form.controls.amount.updateValueAndValidity();
  }

  walletName(code: string): string {
    return WALLET_NAMES[code] ?? code;
  }

  countryName(code: string): string {
    return partnerCountry(code)?.name ?? code;
  }

  /** Réseau ou opérateur de la demande en cours. */
  requestNetwork(): string {
    const r = this.request();
    if (r.country === HOME_COUNTRY) return this.operatorLabel(r.operator);
    return partnerCountry(r.country)?.networks.find((n) => n.code === r.network)?.name ?? r.network;
  }

  /** Crédité ou débité sur le portefeuille. */
  total(q: MobileMoneyQuoteDto): string {
    return this.money(q.accountAmount, this.request().currency);
  }

  /** Frais dans la devise payée (montant converti) ou dans celle du portefeuille. */
  feeText(q: MobileMoneyQuoteDto): string {
    const r = this.request();
    const local = r.localCurrency !== r.currency;
    const fee = local ? q.localFee : q.fee;
    if (Number(fee) === 0) return 'Aucun frais';
    return local ? this.money(fee, r.localCurrency) : this.money(fee, r.currency);
  }

  /** « 1 $ = 644,44 XOF », « 1 XOF = 4,5 FC » ; rien sans conversion. */
  rateText(rate: string | undefined, local: string, wallet: string): string | null {
    const r = Number(rate);
    if (local === wallet || !r) return null;
    return r >= 1
      ? `1 ${unitOf(local)} = ${formatMoney(r, wallet, undefined, 4)}`
      : `1 ${unitOf(wallet)} = ${formatNumber(1 / r, 2)} ${unitOf(local)}`;
  }

  /** Montant payé ou envoyé, dans la devise du pays. */
  paid(op: MobileMoneyOperationDto): string {
    return this.money(op.localAmount, op.localCurrency);
  }

  /** « Airtel Money · +243 99 … », « Orange Money (Côte d'Ivoire) · +225… », « Carte bancaire ». */
  means(op: MobileMoneyOperationDto): string {
    if (op.method !== 'MOBILE_MONEY') return PARTNER_METHOD_LABELS[op.method];
    const network = op.networkName ?? this.operatorLabel(op.operator ?? '');
    const where = op.country !== HOME_COUNTRY ? ` (${this.countryName(op.country)})` : '';
    return `${network}${where} · ${op.phone ? formatPhone(op.phone) : ''}`;
  }

  waitingText(op: MobileMoneyOperationDto): string {
    return op.method === 'MOBILE_MONEY'
      ? this.copy.waiting
      : 'Terminez le paiement sur la page sécurisée de SasPay. Votre compte sera crédité dès la confirmation.';
  }

  operatorLabel(o: string): string {
    return MOBILE_MONEY_OPERATOR_LABELS[o as PartnerOperator] ?? o;
  }

  phone(value: string): string {
    return formatPhone(value);
  }

  /** Indicatif affiché devant le numéro. */
  dialCode(): string {
    return this.countryInfo()?.dialCode ?? partnerCountry(HOME_COUNTRY)?.dialCode ?? '+243';
  }

  /** Opérateur déduit du préfixe du numéro (le titulaire peut le corriger). */
  detectOperator(): void {
    const guess = operatorFromPhone(normalizePhone(this.form.controls.phone.value));
    // RD Congo en dollars : même préfixe, réseau en dollars (vodacom_cd → vodacom_cd_usd)
    if (!this.hosted() && this.country() === HOME_USD_COUNTRY) {
      const home = Object.keys(HOME_NETWORK_OPERATORS).find(
        (k) => HOME_NETWORK_OPERATORS[k] === guess,
      );
      const network = home ? `${home}_usd` : null;
      if (network && this.networkChoices().some((n) => n.value === network)) {
        this.form.controls.network.setValue(network);
      }
      return;
    }
    if (this.foreign()) return;
    if (guess && this.networkChoices().some((n) => n.value === guess)) {
      this.form.controls.operator.setValue(guess);
    }
  }

  async continue(): Promise<void> {
    const f = this.form.controls;
    const checked = this.hosted() ? [f.amount] : [f.phone, f.operator, f.network, f.amount];
    checked.forEach((c) => c.updateValueAndValidity());
    if (checked.some((c) => c.invalid)) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const amount = normalizeAmount(v.amount);
    const country = this.hosted() ? HOME_COUNTRY : this.country();
    const otp = this.hosted() ? null : this.chosenNetwork();
    this.busy.set(true);
    try {
      this.quote.set(
        await this.api.mobileMoneyQuote(
          this.direction,
          this.currency(),
          amount,
          this.method(),
          country,
        ),
      );
      this.request.set({
        country,
        phone: this.hosted() ? '' : this.fullPhone(v.phone),
        operator: v.operator as PartnerOperator,
        network: v.network,
        otpRequired: this.direction === 'DEPOSIT' && !this.hosted() && !!otp?.otpRequired,
        otpInstructions: otp?.otpInstructions ?? null,
        localCurrency: this.localCurrency(),
        currency: this.currency(),
        amount,
        note: v.note.trim(),
      });
      this.operationKey = newOperationKey();
      this.pinForm.reset({ pin: '', otp: '' });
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
    if (this.hosted()) {
      await this.submitHosted();
      return;
    }
    const r = this.request();
    const base = {
      country: r.country,
      currency: r.currency,
      amount: r.amount,
      phone: r.phone,
      idempotencyKey: this.operationKey,
      // Opérateur en RD Congo, réseau SasPay ailleurs (D47)
      ...(r.country === HOME_COUNTRY ? { operator: r.operator } : { network: r.network }),
    };
    let otp = '';
    if (this.direction === 'DEPOSIT' && r.otpRequired) {
      otp = this.pinForm.getRawValue().otp.replace(/\s/g, '');
      if (!/^[0-9A-Za-z]{3,12}$/.test(otp)) {
        this.pinError.set('Saisissez le code de paiement généré sur votre téléphone.');
        return;
      }
    }
    let pin = '';
    if (this.direction === 'WITHDRAWAL') {
      pin = this.pinForm.getRawValue().pin;
      if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) {
        this.pinError.set(`Saisissez votre code PIN à ${PIN_LENGTH} chiffres.`);
        return;
      }
    }
    this.pinError.set(null);
    this.busy.set(true);
    try {
      const op =
        this.direction === 'DEPOSIT'
          ? await this.api.mobileMoneyDeposit({ ...base, ...(otp ? { otp } : {}) })
          : await this.api.mobileMoneyWithdrawal({
              ...base,
              pin,
              ...(r.note ? { note: r.note } : {}),
            });
      this.show(op);
      if (op.status === 'PENDING') this.startPolling(op.id);
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'MOBILE_MONEY_OTP_REQUIRED') {
        this.pinError.set(e.message);
      } else if (e.code === 'TRANSFER_PIN_INVALID' || e.code === 'TRANSFER_PIN_LOCKED') {
        this.pinError.set(e.message);
        this.pinForm.controls.pin.setValue('');
      } else {
        this.snackbar.error(Object.values(e.fields)[0] ?? e.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** Carte ou crypto : opération créée, puis direction la page de paiement du partenaire. */
  private async submitHosted(): Promise<void> {
    const method = this.method();
    if (method === 'MOBILE_MONEY') return;
    this.busy.set(true);
    try {
      const op = await this.api.mobileMoneyHostedDeposit({
        method,
        currency: HOSTED_CURRENCY,
        amount: this.request().amount,
        idempotencyKey: this.operationKey,
      });
      this.show(op);
      if (op.status === 'PENDING') {
        this.startPolling(op.id);
        if (op.checkoutUrl) this.openPage(op.checkoutUrl);
      }
    } catch (err) {
      const e = toApiError(err);
      this.snackbar.error(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.busy.set(false);
    }
  }

  private show(op: MobileMoneyOperationDto): void {
    this.operation.set(op);
    this.step.set(op.status === 'PENDING' ? 'waiting' : 'done');
    if (op.status !== 'PENDING') void this.loadWallet();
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
    }, MOBILE_MONEY_POLL_MS);
  }

  private stopPolling(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  again(): void {
    this.stopPolling();
    this.operation.set(null);
    this.quote.set(null);
    this.form.controls.amount.reset('');
    this.form.controls.note.reset('');
    if (this.direction === 'WITHDRAWAL') {
      this.form.controls.phone.reset('');
      this.form.controls.operator.reset('');
      this.form.controls.network.reset('');
    }
    this.step.set(this.firstStep());
  }
}
