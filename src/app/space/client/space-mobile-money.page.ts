import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  MOBILE_MONEY_OPERATOR_LABELS,
  PARTNER_OPERATORS,
  PIN_LENGTH,
  formatPhone,
  normalizePhone,
  operatorFromPhone,
} from '../../domain';
import type {
  FeeQuoteDto,
  MobileMoneyAvailabilityDto,
  MobileMoneyOperationDto,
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
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { spaceMoney } from '../space-display';

export type MobileMoneyDirection = 'DEPOSIT' | 'WITHDRAWAL';
type Step = 'form' | 'confirm' | 'waiting' | 'done';

/** Intervalle de suivi d'une opération en attente. */
export const MOBILE_MONEY_POLL_MS = 4000;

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
      'Le mobile money se fait en francs congolais (FC).',
    ],
  },
  WITHDRAWAL: {
    icon: 'arrow-up',
    title: 'Vers mobile money',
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
    ReactiveFormsModule,
    RouterLink,
    IconComponent,
    PageHeaderComponent,
    PasswordToggleComponent,
    SpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header [icon]="copy.icon" [title]="copy.title" [subtitle]="copy.subtitle" />

    <div class="page-body">
      <div class="page-split">
        <div class="page-split__main">
          @if (!availability()) {
            <section class="card mm__loading"><kp-spinner /></section>
          } @else if (!availability()!.enabled) {
            <section class="card mm__off">
              <span class="mm__off-icon" aria-hidden="true"
                ><kp-icon name="clock" [size]="26"
              /></span>
              <h2 class="card__title">Service momentanément indisponible</h2>
              <p>Le mobile money n’est pas disponible pour le moment. Réessayez plus tard.</p>
              <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
            </section>
          } @else {
            @switch (step()) {
              @case ('form') {
                <section class="card">
                  <div class="card__head">
                    <h2 class="card__title">
                      {{ direction === 'DEPOSIT' ? 'Nouvel ajout' : 'Nouvel envoi' }}
                    </h2>
                  </div>
                  <form
                    class="mm__form mm__grid"
                    [formGroup]="form"
                    (ngSubmit)="continue()"
                    novalidate
                  >
                    <div class="field">
                      <label for="mm-phone" class="field__label">{{ copy.phoneLabel }}</label>
                      <input
                        id="mm-phone"
                        type="tel"
                        inputmode="tel"
                        class="input"
                        formControlName="phone"
                        autocomplete="off"
                        placeholder="099 123 4567"
                        (input)="detectOperator()"
                        [attr.aria-invalid]="
                          form.controls.phone.invalid && form.controls.phone.touched
                        "
                      />
                      @if (form.controls.phone.touched && form.controls.phone.errors; as e) {
                        <span class="field__error">{{ e['phone'] ?? 'Indiquez le numéro.' }}</span>
                      }
                    </div>

                    <div class="field">
                      <label for="mm-operator" class="field__label">Opérateur</label>
                      <select id="mm-operator" class="select" formControlName="operator">
                        <option value="" disabled>Choisissez l’opérateur</option>
                        @for (o of operators; track o) {
                          <option [value]="o">{{ operatorLabel(o) }}</option>
                        }
                      </select>
                      @if (form.controls.operator.touched && form.controls.operator.invalid) {
                        <span class="field__error">Choisissez l’opérateur.</span>
                      }
                    </div>

                    <div class="field">
                      <label for="mm-amount" class="field__label">Montant (FC)</label>
                      <input
                        id="mm-amount"
                        type="text"
                        inputmode="decimal"
                        class="input"
                        formControlName="amount"
                        autocomplete="off"
                        [attr.aria-invalid]="
                          form.controls.amount.invalid && form.controls.amount.touched
                        "
                      />
                      @if (
                        form.controls.amount.touched && form.controls.amount.errors?.['amount'];
                        as m
                      ) {
                        <span class="field__error">{{ m }}</span>
                      } @else if (wallet(); as w) {
                        <span class="field__hint"
                          >Solde : {{ money(w.balance, w.currency, w.symbol) }}</span
                        >
                      }
                    </div>

                    @if (direction === 'WITHDRAWAL') {
                      <div class="field">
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

                    <div class="mm__wide">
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
                      <dl class="mm__kv">
                        <div class="mm__to">
                          <dt>Numéro</dt>
                          <dd>
                            <strong>{{ phone(request().phone) }}</strong>
                            <span>{{ operatorLabel(request().operator) }}</span>
                          </dd>
                        </div>
                        <div>
                          <dt>{{ direction === 'DEPOSIT' ? 'Montant payé' : 'Montant envoyé' }}</dt>
                          <dd class="tabular">{{ money(request().amount, 'CDF') }}</dd>
                        </div>
                        <div>
                          <dt>Frais KinPay</dt>
                          <dd class="tabular">
                            {{ q.fee === '0' ? 'Aucun frais' : money(q.fee, 'CDF') }}
                          </dd>
                        </div>
                        <div class="mm__total">
                          <dt>{{ copy.totalLabel }}</dt>
                          <dd class="tabular">{{ money(q.accountAmount, 'CDF') }}</dd>
                        </div>
                        @if (request().note) {
                          <div>
                            <dt>Note</dt>
                            <dd>{{ request().note }}</dd>
                          </div>
                        }
                      </dl>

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
                        } @else {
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
                            {{ copy.submit }} {{ money(request().amount, 'CDF') }}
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
                    <p class="mm__state-amount tabular">{{ money(op.amount, op.currency) }}</p>
                    <p class="mm__state-text">{{ copy.waiting }}</p>
                    <p class="mm__state-to">
                      {{ operatorLabel(op.operator) }} · {{ phone(op.phone) }}
                    </p>
                    @if (op.checkoutUrl) {
                      <a
                        class="btn btn--primary"
                        [href]="op.checkoutUrl"
                        target="_blank"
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
                    <p class="mm__state-amount tabular">{{ money(op.amount, op.currency) }}</p>
                    <p class="mm__state-to">
                      {{ operatorLabel(op.operator) }} · {{ phone(op.phone) }}
                    </p>
                    @if (op.status === 'FAILED') {
                      <p class="mm__state-text">
                        {{ op.failureReason ?? 'L’opération n’a pas abouti.' }}
                        @if (direction === 'WITHDRAWAL' && op.transactionId) {
                          Votre compte a été remboursé.
                        }
                      </p>
                    }
                    <dl class="mm__kv mm__kv--receipt">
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
            <section class="card">
              <h2 class="card__title mm__side-title">Mon solde en francs</h2>
              <p class="mm__balance tabular">{{ money(w.balance, w.currency, w.symbol) }}</p>
            </section>
          }
          <section class="card">
            <h2 class="card__title mm__side-title">Bon à savoir</h2>
            <ul class="mm__tips">
              @for (t of copy.tips; track t) {
                <li>{{ t }}</li>
              }
              @if (availability()?.testMaxAmount; as max) {
                <li class="mm__test">
                  Environnement de test : {{ money(max, 'CDF') }} au plus par opération, numéros
                  autorisés seulement.
                </li>
              }
            </ul>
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
    .mm__total {
      border-top: 1px solid var(--border);
      padding-top: 10px;
      font-size: 15px !important;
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
    .mm__kv--receipt {
      width: 100%;
      max-width: 360px;
      text-align: left;
    }
    .mm__side-title {
      margin-bottom: 12px;
    }
    .mm__balance {
      font-size: 24px;
      font-weight: 700;
    }
    .mm__tips {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 13.5px;
      color: var(--text-body);
      line-height: 1.45;
    }
    .mm__test {
      color: var(--warning-text);
    }
    @media (max-width: 640px) {
      .mm__form.mm__grid {
        grid-template-columns: minmax(0, 1fr);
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

  readonly direction: MobileMoneyDirection =
    inject(ActivatedRoute).snapshot.data['direction'] === 'WITHDRAWAL' ? 'WITHDRAWAL' : 'DEPOSIT';
  readonly copy = COPY[this.direction];
  readonly home = this.store.home;
  readonly pinLength = PIN_LENGTH;
  readonly money = spaceMoney;
  readonly operators = PARTNER_OPERATORS;

  readonly availability = signal<MobileMoneyAvailabilityDto | null>(null);
  readonly wallet = signal<WalletDto | null>(null);
  readonly step = signal<Step>('form');
  readonly busy = signal(false);
  readonly quote = signal<FeeQuoteDto | null>(null);
  readonly request = signal<{
    phone: string;
    operator: PartnerOperator;
    amount: string;
    note: string;
  }>({ phone: '', operator: 'MPESA', amount: '0', note: '' });
  readonly operation = signal<MobileMoneyOperationDto | null>(null);
  readonly pinError = signal<string | null>(null);
  /** Clé d'opération : une par vérification, pour qu'un double clic ne crée qu'une opération. */
  private operationKey = '';
  private timer: ReturnType<typeof setInterval> | null = null;

  readonly form = this.fb.group({
    phone: ['', [Validators.required, congoPhone]],
    operator: ['', Validators.required],
    amount: ['', [(c: AbstractControl) => this.amountValidator(c)]],
    note: [''],
  });
  readonly pinForm = this.fb.group({ pin: [''] });

  constructor() {
    this.destroyRef.onDestroy(() => this.stopPolling());
  }

  ngOnInit(): void {
    const me = this.store.me();
    if (this.direction === 'DEPOSIT' && me) {
      this.form.controls.phone.setValue(formatPhone(me.phone));
      this.detectOperator();
    }
    void this.api
      .mobileMoneyAvailability()
      .then((a) => this.availability.set(a))
      .catch(() =>
        this.availability.set({
          enabled: false,
          currency: 'CDF',
          operators: [],
          testMaxAmount: null,
        }),
      );
    void this.loadWallet();
  }

  private async loadWallet(): Promise<void> {
    try {
      const { wallets } = await this.api.wallets();
      this.wallet.set(wallets.find((w) => w.currency === 'CDF') ?? null);
    } catch {
      this.wallet.set(null);
    }
  }

  private amountValidator(control: AbstractControl): ValidationErrors | null {
    const problem = amountError(String(control.value ?? ''), 0);
    return problem ? { amount: problem } : null;
  }

  operatorLabel(o: string): string {
    return MOBILE_MONEY_OPERATOR_LABELS[o as PartnerOperator] ?? o;
  }

  phone(value: string): string {
    return formatPhone(value);
  }

  /** Opérateur déduit du préfixe du numéro (le titulaire peut le corriger). */
  detectOperator(): void {
    const guess = operatorFromPhone(normalizePhone(this.form.controls.phone.value));
    if (guess && (PARTNER_OPERATORS as readonly string[]).includes(guess)) {
      this.form.controls.operator.setValue(guess);
    }
  }

  async continue(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const amount = normalizeAmount(v.amount);
    this.busy.set(true);
    try {
      this.quote.set(await this.api.mobileMoneyQuote(this.direction, 'CDF', amount));
      this.request.set({
        phone: normalizePhone(v.phone),
        operator: v.operator as PartnerOperator,
        amount,
        note: v.note.trim(),
      });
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
    const r = this.request();
    const base = {
      currency: 'CDF',
      amount: r.amount,
      operator: r.operator,
      phone: r.phone,
      idempotencyKey: this.operationKey,
    };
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
          ? await this.api.mobileMoneyDeposit(base)
          : await this.api.mobileMoneyWithdrawal({
              ...base,
              pin,
              ...(r.note ? { note: r.note } : {}),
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
    }
    this.step.set('form');
  }
}
