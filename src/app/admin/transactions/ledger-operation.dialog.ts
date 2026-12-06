import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { AccountType, AdjustmentDirection, WalletDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { amountError, ledgerMoney, newOperationKey, normalizeAmount } from './transactions-display';

export type LedgerOperationMode = 'funding' | 'adjustment';

export interface LedgerOperationData {
  mode: LedgerOperationMode;
  account: { id: string; displayName: string; type: AccountType };
  /** Soldes du compte : devises proposées (monnaies actives) et solde actuel. */
  wallets: WalletDto[];
}

const MIN_REASON = 5;
const MIN_REF = 3;

/**
 * « Approvisionner l'agent » (D41) : KinPay a reçu l'argent, l'agent reçoit la monnaie électronique ;
 * « Ajuster le portefeuille » : crédit ou débit correctif, motif obligatoire.
 * Une clé d'opération par ouverture : un double clic ou un nouvel envoi ne crée qu'une transaction.
 */
@Component({
  selector: 'kp-ledger-operation-dialog',
  imports: [FormsModule, DialogShellComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="dialog-form" (ngSubmit)="submit()" novalidate>
      <kp-dialog-shell
        titleId="ledger-operation-title"
        [title]="funding ? 'Approvisionner l’agent' : 'Ajuster le portefeuille'"
        [subtitle]="data.account.displayName"
        icon="currency"
        [tone]="funding ? 'primary' : 'warning'"
      >
        <p class="lo__text">
          @if (funding) {
            À faire une fois l’argent reçu par KinPay (versement, virement). Le montant est débité
            de la trésorerie KinPay et crédité sur le portefeuille de l’agent.
          } @else {
            Correction d’une erreur : le portefeuille est crédité ou débité, la contrepartie est
            inscrite au compte interne « Ajustements ». Un débit ne peut pas rendre le solde
            négatif.
          }
        </p>

        @if (!funding) {
          <div class="field">
            <span class="field__label" id="lo-direction-label">Sens</span>
            <div class="chips" role="group" aria-labelledby="lo-direction-label">
              @for (d of directions; track d.key) {
                <button
                  type="button"
                  class="chip"
                  [class.is-selected]="direction() === d.key"
                  [attr.aria-pressed]="direction() === d.key"
                  (click)="direction.set(d.key)"
                >
                  {{ d.label }}
                </button>
              }
            </div>
          </div>
        }

        <div class="dialog-row">
          <div class="field">
            <label for="lo-currency" class="field__label">Devise</label>
            <select
              id="lo-currency"
              name="currency"
              class="select"
              [ngModel]="currency()"
              (ngModelChange)="currency.set($event)"
            >
              @for (w of currencies; track w.currency) {
                <option [value]="w.currency">{{ w.currency }}</option>
              }
            </select>
            @if (wallet(); as w) {
              <span class="field__hint">Solde actuel : {{ money(w.balance, w) }}</span>
            }
          </div>
          <div class="field dialog-row__wide">
            <label for="lo-amount" class="field__label">Montant</label>
            <input
              id="lo-amount"
              name="amount"
              class="input tabular"
              inputmode="decimal"
              autocomplete="off"
              placeholder="Ex. : 150 000"
              cdkFocusInitial
              [attr.aria-invalid]="shownAmountError() ? true : null"
              aria-describedby="lo-amount-hint"
              [ngModel]="amount()"
              (ngModelChange)="amount.set($event)"
            />
            @if (shownAmountError(); as e) {
              <span class="field__error" id="lo-amount-hint">{{ e }}</span>
            } @else {
              <span class="field__hint" id="lo-amount-hint">{{ amountHint() }}</span>
            }
          </div>
        </div>

        @if (funding) {
          <div class="field">
            <label for="lo-ref" class="field__label">Référence du versement</label>
            <input
              id="lo-ref"
              name="externalRef"
              class="input"
              maxlength="100"
              autocomplete="off"
              placeholder="N° de bordereau, de virement…"
              [attr.aria-invalid]="refError() ? true : null"
              aria-describedby="lo-ref-hint"
              [ngModel]="externalRef()"
              (ngModelChange)="externalRef.set($event)"
            />
            @if (refError(); as e) {
              <span class="field__error" id="lo-ref-hint">{{ e }}</span>
            } @else {
              <span class="field__hint" id="lo-ref-hint"
                >Preuve de l’argent reçu par KinPay, reprise au journal.</span
              >
            }
          </div>
        }

        <div class="field">
          <label for="lo-reason" class="field__label">{{
            funding ? 'Commentaire (facultatif)' : 'Motif'
          }}</label>
          <textarea
            id="lo-reason"
            name="reason"
            class="textarea"
            rows="2"
            maxlength="500"
            [placeholder]="
              funding ? 'Ex. : dépôt à l’agence de Gombe…' : 'Ex. : double saisie du 04/12…'
            "
            [attr.aria-invalid]="reasonError() ? true : null"
            aria-describedby="lo-reason-hint"
            [ngModel]="reason()"
            (ngModelChange)="reason.set($event)"
          ></textarea>
          @if (reasonError(); as e) {
            <span class="field__error" id="lo-reason-hint">{{ e }}</span>
          } @else {
            <span class="field__hint" id="lo-reason-hint">Inscrit au journal d'audit.</span>
          }
        </div>

        <ng-container ngProjectAs="[dialogFooter]">
          <button type="button" class="btn btn--secondary" (click)="ref.close()">Annuler</button>
          <button
            type="submit"
            class="btn btn--primary"
            [disabled]="saving() || !wallet()"
            [attr.aria-busy]="saving() || null"
          >
            @if (saving()) {
              <kp-spinner />
            }
            {{ saving() ? 'Enregistrement…' : confirmLabel() }}
          </button>
        </ng-container>
      </kp-dialog-shell>
    </form>
  `,
  styles: `
    .lo__text {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
    }
  `,
})
export class LedgerOperationDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<LedgerOperationData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly funding = this.data.mode === 'funding';
  readonly directions: { key: AdjustmentDirection; label: string }[] = [
    { key: 'CREDIT', label: 'Crédit' },
    { key: 'DEBIT', label: 'Débit' },
  ];
  readonly currencies = this.data.wallets.filter((w) => w.currencyActive);
  /** Une clé par ouverture de la fenêtre (idempotence). */
  private readonly operationKey = newOperationKey();

  readonly currency = signal(this.currencies[0]?.currency ?? '');
  readonly direction = signal<AdjustmentDirection>('CREDIT');
  readonly amount = signal('');
  readonly externalRef = signal('');
  readonly reason = signal('');
  readonly submitted = signal(false);
  readonly saving = signal(false);

  readonly wallet = computed(() => this.currencies.find((w) => w.currency === this.currency()));
  readonly amountError = computed(() => amountError(this.amount(), this.wallet()?.decimals ?? 2));
  readonly shownAmountError = computed(() =>
    this.submitted() || this.amount().trim() ? this.amountError() : null,
  );
  readonly amountHint = computed(() => {
    const w = this.wallet();
    if (!w || this.amountError()) return 'Chiffres uniquement ; virgule pour les décimales.';
    const sign = this.funding || this.direction() === 'CREDIT' ? '+' : '−';
    return `${sign} ${this.money(normalizeAmount(this.amount()), w)} sur le portefeuille`;
  });
  readonly refError = computed(() =>
    this.funding && this.submitted() && this.externalRef().trim().length < MIN_REF
      ? `Indiquez la référence du versement (${MIN_REF} caractères au moins).`
      : null,
  );
  readonly reasonError = computed(() =>
    !this.funding && this.submitted() && this.reason().trim().length < MIN_REASON
      ? `Indiquez le motif (${MIN_REASON} caractères au moins).`
      : null,
  );
  readonly confirmLabel = computed(() => {
    if (this.funding) return 'Approvisionner';
    return this.direction() === 'CREDIT' ? 'Créditer le portefeuille' : 'Débiter le portefeuille';
  });

  money(value: string, w: WalletDto): string {
    return ledgerMoney(value, w.currency, w.symbol);
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    const w = this.wallet();
    if (!w) return;
    const firstError = this.amountError()
      ? 'lo-amount'
      : this.refError()
        ? 'lo-ref'
        : this.reasonError()
          ? 'lo-reason'
          : null;
    if (firstError) {
      document.getElementById(firstError)?.focus();
      return;
    }
    const amount = normalizeAmount(this.amount());
    const reason = this.reason().trim();
    this.saving.set(true);
    try {
      const result = this.funding
        ? await this.api.fundAgent({
            agentId: this.data.account.id,
            currency: w.currency,
            amount,
            externalRef: this.externalRef().trim(),
            reason: reason || undefined,
            idempotencyKey: this.operationKey,
          })
        : await this.api.adjustWallet({
            accountId: this.data.account.id,
            currency: w.currency,
            direction: this.direction(),
            amount,
            reason,
            idempotencyKey: this.operationKey,
          });
      const money = this.money(amount, w);
      this.ref.close(
        this.funding
          ? `${result.reference} : ${money} crédités à ${this.data.account.displayName}.`
          : `${result.reference} : ${this.direction() === 'CREDIT' ? 'crédit' : 'débit'} de ${money} enregistré.`,
      );
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.saving.set(false);
    }
  }
}
