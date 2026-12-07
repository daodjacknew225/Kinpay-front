import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PIN_LENGTH, formatPhone, normalizePhone } from '../../domain';
import type {
  SavedRecipientDto,
  SpaceTransactionDetailDto,
  TransferPreviewDto,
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
import { CurrencyLogoComponent } from '../../shared/ui/currency-logo.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { spaceMoney } from '../space-display';

type Step = 'form' | 'confirm' | 'done';

/**
 * Envoyer de l'argent (D44) : à un autre client KinPay par son numéro, dans la même devise.
 * Trois étapes : saisie, vérification (frais, total) avec le code PIN, reçu.
 * ?to=<numéro> préremplit le destinataire (QR code de la page « Recevoir », carnet).
 */
@Component({
  selector: 'kp-space-send-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IconComponent,
    PageHeaderComponent,
    CurrencyLogoComponent,
    PasswordToggleComponent,
    SpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header
      icon="send"
      title="Envoyer de l’argent"
      subtitle="À un autre client KinPay Cash, avec son numéro de téléphone."
    />

    <div class="page-body">
      <div class="page-split">
        <div class="page-split__main">
          @switch (step()) {
            @case ('form') {
              <section class="card">
                <div class="card__head">
                  <h2 class="card__title">Nouvel envoi</h2>
                </div>

                @if (recipients().length) {
                  <div class="ss__book">
                    <div class="ss__book-head">
                      <span>Mes destinataires</span>
                      <a [routerLink]="home() + '/destinataires'">Gérer</a>
                    </div>
                    <div class="chips">
                      @for (r of recipients(); track r.id) {
                        <button
                          type="button"
                          class="chip"
                          [class.is-selected]="isPicked(r)"
                          (click)="pick(r)"
                        >
                          {{ r.nickname ?? r.name }}
                        </button>
                      }
                    </div>
                  </div>
                }

                <form
                  class="ss__form ss__grid"
                  [formGroup]="form"
                  (ngSubmit)="continue()"
                  novalidate
                >
                  <div class="field">
                    <label for="to-phone" class="field__label">Numéro du destinataire</label>
                    <input
                      id="to-phone"
                      type="tel"
                      inputmode="tel"
                      class="input"
                      formControlName="phone"
                      autocomplete="off"
                      placeholder="081 234 5678"
                      [attr.aria-invalid]="
                        form.controls.phone.invalid && form.controls.phone.touched
                      "
                    />
                    @if (form.controls.phone.touched && form.controls.phone.errors; as e) {
                      <span class="field__error">{{
                        e['phone'] ?? 'Indiquez le numéro du destinataire.'
                      }}</span>
                    }
                  </div>

                  <div class="ss__money">
                    <div class="ss__row">
                      <div class="field ss__amount">
                        <label for="amount" class="field__label">Montant</label>
                        <input
                          id="amount"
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
                        }
                      </div>
                      <div class="field ss__currency">
                        <label for="currency" class="field__label">Devise</label>
                        <select id="currency" class="select" formControlName="currency">
                          @for (w of wallets(); track w.currency) {
                            <option [value]="w.currency">{{ w.currency }}</option>
                          }
                        </select>
                      </div>
                    </div>
                    @if (wallet(); as w) {
                      <p class="ss__hint">
                        Solde disponible :
                        <strong>{{ money(w.balance, w.currency, w.symbol) }}</strong>
                      </p>
                    }
                  </div>

                  <div class="field ss__wide">
                    <label for="note" class="field__label"
                      >Note pour le destinataire (facultatif)</label
                    >
                    <input
                      id="note"
                      type="text"
                      class="input"
                      formControlName="note"
                      maxlength="140"
                      placeholder="Par exemple : loyer de décembre"
                    />
                  </div>

                  <div class="ss__wide">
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
              @if (preview(); as p) {
                <section class="card">
                  <div class="card__head">
                    <h2 class="card__title">Vérifiez avant d’envoyer</h2>
                  </div>
                  <div class="ss__confirm">
                    <dl class="ss__kv">
                      <div class="ss__to">
                        <dt>Destinataire</dt>
                        <dd>
                          <strong>{{ p.recipient.name }}</strong>
                          <span>{{ phone(p.recipient.phone) }}</span>
                        </dd>
                      </div>
                      <div>
                        <dt>Montant envoyé</dt>
                        <dd class="tabular">{{ money(p.amount, p.currency) }}</dd>
                      </div>
                      <div>
                        <dt>Frais</dt>
                        <dd class="tabular">
                          {{ p.fee === '0' ? 'Aucun frais' : money(p.fee, p.currency) }}
                        </dd>
                      </div>
                      <div class="ss__total">
                        <dt>Total débité</dt>
                        <dd class="tabular">{{ money(p.total, p.currency) }}</dd>
                      </div>
                      @if (note()) {
                        <div>
                          <dt>Note</dt>
                          <dd>{{ note() }}</dd>
                        </div>
                      }
                    </dl>

                    <form class="ss__form" [formGroup]="confirmForm" (ngSubmit)="send()" novalidate>
                      @if (!p.saved) {
                        <label class="ss__check">
                          <input type="checkbox" class="checkbox" formControlName="save" />
                          Ajouter {{ p.recipient.name }} à mes destinataires
                        </label>
                      }
                      <div class="field ss__pin">
                        <label for="pin" class="field__label">Votre code PIN</label>
                        <div class="password-field">
                          <input
                            #pinInput
                            id="pin"
                            type="password"
                            inputmode="numeric"
                            [attr.maxlength]="pinLength"
                            class="input"
                            formControlName="pin"
                            autocomplete="off"
                            [attr.aria-invalid]="!!pinError() || null"
                            aria-describedby="pin-hint"
                          />
                          <kp-password-toggle [field]="pinInput" />
                        </div>
                        @if (pinError(); as e) {
                          <span class="field__error">{{ e }}</span>
                        } @else {
                          <span id="pin-hint" class="field__hint"
                            >Le code PIN à {{ pinLength }} chiffres de votre espace.</span
                          >
                        }
                      </div>
                      <div class="ss__actions">
                        <button
                          type="submit"
                          class="btn btn--primary"
                          [disabled]="busy()"
                          [attr.aria-busy]="busy() || null"
                        >
                          @if (busy()) {
                            <kp-spinner />
                          }
                          Envoyer {{ money(p.amount, p.currency) }}
                        </button>
                        <button
                          type="button"
                          class="btn btn--secondary"
                          [disabled]="busy()"
                          (click)="back()"
                        >
                          Modifier
                        </button>
                      </div>
                    </form>
                  </div>
                </section>
              }
            }

            @case ('done') {
              @if (receipt(); as r) {
                <section class="card ss__done" aria-live="polite">
                  <span class="ss__done-icon" aria-hidden="true"
                    ><kp-icon name="check" [size]="28"
                  /></span>
                  <h2 class="ss__done-title">Envoi effectué</h2>
                  <p class="ss__done-amount tabular">{{ money(r.amount, r.currency) }}</p>
                  <p class="ss__done-to">à {{ r.counterpart }}</p>
                  <dl class="ss__kv ss__kv--receipt">
                    <div>
                      <dt>Référence</dt>
                      <dd>{{ r.reference }}</dd>
                    </div>
                    <div>
                      <dt>Frais</dt>
                      <dd class="tabular">{{ money(r.fee, r.currency) }}</dd>
                    </div>
                    @if (r.balanceAfter !== null) {
                      <div>
                        <dt>Solde restant</dt>
                        <dd class="tabular">{{ money(r.balanceAfter, r.currency) }}</dd>
                      </div>
                    }
                  </dl>
                  <div class="ss__actions ss__actions--center">
                    <button type="button" class="btn btn--primary" (click)="again()">
                      Nouvel envoi
                    </button>
                    <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
                  </div>
                </section>
              }
            }
          }
        </div>

        <aside class="page-split__side" aria-label="Informations">
          @if (wallets().length) {
            <section class="card">
              <h2 class="card__title ss__side-title">Mes soldes</h2>
              <ul class="ss__balances">
                @for (w of wallets(); track w.currency) {
                  <li>
                    <kp-currency-logo [symbol]="w.symbol" [size]="24" />
                    <span>{{ w.currency }}</span>
                    <strong class="tabular">{{ money(w.balance, w.currency, w.symbol) }}</strong>
                  </li>
                }
              </ul>
            </section>
          }
          <section class="card">
            <h2 class="card__title ss__side-title">Bon à savoir</h2>
            <ul class="ss__tips">
              <li>Les frais sont à votre charge : le destinataire reçoit le montant exact.</li>
              <li>L’argent arrive dans la même devise : un envoi en FC est reçu en FC.</li>
              <li>Le destinataire doit avoir un compte client KinPay Cash actif.</li>
              <li>Chaque envoi se confirme avec votre code PIN.</li>
              <li>Des plafonds s’appliquent selon votre niveau de vérification.</li>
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
    .ss__form.ss__grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px 20px;
      align-items: start;
    }
    .ss__wide {
      grid-column: 1 / -1;
    }
    .ss__money {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ss__confirm {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 24px 40px;
      align-items: start;
    }
    .ss__confirm .ss__kv {
      margin: 0;
    }
    .ss__side-title {
      margin-bottom: 12px;
    }
    .ss__balances {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .ss__balances li {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 14px;
      color: var(--text-body);
    }
    .ss__balances strong {
      margin-left: auto;
      color: var(--text);
    }
    .ss__tips {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 13.5px;
      color: var(--text-body);
      line-height: 1.45;
    }
    .ss__book {
      margin-bottom: 18px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--border);
    }
    .ss__book-head {
      display: flex;
      justify-content: space-between;
      font-size: 13px;
      font-weight: 600;
      color: var(--text-body);
      margin-bottom: 8px;
    }
    .ss__form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .ss__row {
      display: flex;
      gap: 12px;
    }
    .ss__amount {
      flex: 1 1 auto;
    }
    .ss__currency {
      flex: 0 0 110px;
    }
    .ss__hint {
      font-size: 13px;
      color: var(--text-muted);
    }
    .ss__kv {
      margin: 0 0 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .ss__kv > div {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      font-size: 14px;
    }
    .ss__kv dt {
      color: var(--text-muted);
    }
    .ss__kv dd {
      margin: 0;
      font-weight: 600;
      text-align: right;
    }
    .ss__to dd {
      display: flex;
      flex-direction: column;
    }
    .ss__to dd span {
      font-weight: 400;
      font-size: 13px;
      color: var(--text-muted);
    }
    .ss__total {
      border-top: 1px solid var(--border);
      padding-top: 10px;
      font-size: 15px !important;
    }
    .ss__check {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 14px;
      cursor: pointer;
    }
    .ss__pin {
      max-width: 340px;
    }
    .ss__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .ss__actions--center {
      justify-content: center;
    }
    .ss__done {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }
    .ss__done-icon {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--success-text);
      background: var(--success-bg);
      margin-bottom: 6px;
    }
    .ss__done-title {
      font-size: 20px;
      font-weight: 700;
    }
    .ss__done-amount {
      font-size: 28px;
      font-weight: 700;
    }
    .ss__done-to {
      color: var(--text-muted);
      margin-bottom: 12px;
    }
    .ss__kv--receipt {
      width: 100%;
      max-width: 360px;
      text-align: left;
    }
    @media (max-width: 640px) {
      .ss__form.ss__grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @media (max-width: 480px) {
      .ss__currency {
        flex-basis: 96px;
      }
    }
  `,
})
export class SpaceSendPage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly store = inject(SpaceStore);
  private readonly snackbar = inject(SnackbarService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly home = this.store.home;
  readonly pinLength = PIN_LENGTH;
  readonly money = spaceMoney;
  readonly step = signal<Step>('form');
  readonly busy = signal(false);
  readonly wallets = signal<WalletDto[]>([]);
  readonly recipients = signal<SavedRecipientDto[]>([]);
  readonly preview = signal<TransferPreviewDto | null>(null);
  readonly receipt = signal<SpaceTransactionDetailDto | null>(null);
  readonly pinError = signal<string | null>(null);
  readonly note = signal('');
  /** Clé d'opération : une par vérification, pour qu'un double envoi ne crée qu'une transaction. */
  private operationKey = '';

  readonly form = this.fb.group({
    phone: ['', [Validators.required, congoPhone]],
    amount: ['', [(c: AbstractControl) => this.amountValidator(c)]],
    currency: [''],
    note: [''],
  });
  readonly confirmForm = this.fb.group({ pin: [''], save: [false] });

  private readonly currency = toSignal(this.form.controls.currency.valueChanges, {
    initialValue: '',
  });
  readonly wallet = computed(
    () => this.wallets().find((w) => w.currency === this.currency()) ?? null,
  );

  ngOnInit(): void {
    const to = this.route.snapshot.queryParamMap.get('to');
    if (to) this.form.controls.phone.setValue(formatPhone(normalizePhone(to)));
    void this.loadWallets();
    void this.api
      .recipients()
      .then((r) => this.recipients.set(r))
      .catch(() => undefined);
  }

  private async loadWallets(): Promise<void> {
    try {
      const { wallets } = await this.api.wallets();
      const usable = wallets.filter((w) => w.currencyActive);
      this.wallets.set(usable);
      // Devise par défaut : la première où le client a un solde, sinon la monnaie par défaut
      const first = usable.find((w) => Number(w.balance) > 0) ?? usable[0];
      if (first && !this.form.controls.currency.value) {
        this.form.controls.currency.setValue(first.currency);
      }
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    }
  }

  private amountValidator(control: AbstractControl): ValidationErrors | null {
    // Appelé dès la création du formulaire : la devise se lit dans le groupe, pas dans un signal
    const currency: unknown = control.parent?.get('currency')?.value;
    const decimals = this.wallets().find((w) => w.currency === currency)?.decimals ?? 2;
    const problem = amountError(String(control.value ?? ''), decimals);
    return problem ? { amount: problem } : null;
  }

  phone(value: string): string {
    return formatPhone(value);
  }

  isPicked(r: SavedRecipientDto): boolean {
    return normalizePhone(this.form.controls.phone.value) === r.phone;
  }

  pick(r: SavedRecipientDto): void {
    this.form.controls.phone.setValue(formatPhone(r.phone));
    this.form.controls.phone.markAsTouched();
  }

  async continue(): Promise<void> {
    this.form.controls.amount.updateValueAndValidity();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.busy.set(true);
    try {
      const preview = await this.api.transferPreview({
        phone: normalizePhone(v.phone),
        currency: v.currency,
        amount: normalizeAmount(v.amount),
      });
      this.preview.set(preview);
      this.note.set(v.note.trim());
      this.operationKey = newOperationKey();
      this.confirmForm.reset({ pin: '', save: false });
      this.pinError.set(null);
      this.step.set('confirm');
    } catch (err) {
      const e = toApiError(err);
      this.snackbar.error(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.busy.set(false);
    }
  }

  async send(): Promise<void> {
    const p = this.preview();
    if (!p) return;
    const { pin, save } = this.confirmForm.getRawValue();
    if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) {
      this.pinError.set(`Saisissez votre code PIN à ${PIN_LENGTH} chiffres.`);
      return;
    }
    this.pinError.set(null);
    this.busy.set(true);
    try {
      const receipt = await this.api.transfer({
        phone: p.recipient.phone,
        currency: p.currency,
        amount: p.amount,
        pin,
        note: this.note() || undefined,
        saveRecipient: !p.saved && save,
        idempotencyKey: this.operationKey,
      });
      this.receipt.set(receipt);
      this.step.set('done');
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'TRANSFER_PIN_INVALID' || e.code === 'TRANSFER_PIN_LOCKED') {
        this.pinError.set(e.message);
        this.confirmForm.controls.pin.setValue('');
      } else {
        this.snackbar.error(Object.values(e.fields)[0] ?? e.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  back(): void {
    this.step.set('form');
  }

  again(): void {
    const currency = this.form.controls.currency.value;
    this.form.reset({ phone: '', amount: '', currency, note: '' });
    this.preview.set(null);
    this.receipt.set(null);
    this.step.set('form');
    void this.loadWallets();
    void this.api
      .recipients()
      .then((r) => this.recipients.set(r))
      .catch(() => undefined);
  }
}
