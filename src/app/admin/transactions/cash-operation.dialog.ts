import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  MOBILE_MONEY_OPERATORS,
  MOBILE_MONEY_OPERATOR_LABELS,
  PARTNER_CURRENCY,
  PARTNER_OPERATORS,
  formatPhone,
  normalizePhone,
  operatorFromPhone,
} from '../../domain';
import type {
  AccountListItemDto,
  CashDirection,
  FeeQuoteDto,
  LedgerChannel,
  MobileMoneyOperator,
  PartnerOperator,
  WalletDto,
} from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { AccountPickerComponent } from './account-picker.component';
import type { WalletOwner } from './account-wallets.component';
import { amountError, ledgerMoney, newOperationKey, normalizeAmount } from './transactions-display';

export interface CashOperationData {
  /** « Ajouter de l'argent » (IN) ou « Faire un retrait » (OUT). */
  direction: CashDirection;
  /** Compte de la fiche ; absent depuis l'écran Transactions (le compte se choisit d'abord). */
  account?: WalletOwner;
}

type Mode = 'deposit' | 'withdrawal' | 'funding' | 'defunding';
/** Mobile money : demande envoyée par le partenaire SasPay, ou opération déjà faite à saisir (D45). */
export type MobileMoneyMode = 'PARTNER' | 'MANUAL';

const MIN_REF = 3;
const QUOTE_DELAY_MS = 300;

/** Raison pour laquelle le compte ne peut pas faire l'opération, ou null. */
export function cashBlocked(
  a: Pick<WalletOwner, 'type' | 'status' | 'kycLevel'>,
  direction: CashDirection,
): string | null {
  if (a.type === 'AGENT' && direction === 'OUT') return null;
  if (a.status !== 'ACTIVE') return 'Compte bloqué';
  if (a.type === 'AGENT' && a.kycLevel < 2) return 'Approvisionnement au niveau KYC 2';
  return null;
}

const agentUnavailable = (a: AccountListItemDto): string | null =>
  a.status !== 'ACTIVE' ? 'Bloqué' : a.kycLevel < 2 ? 'KYC 2 requis' : null;

const TEXTS: Record<Mode | 'depositMm' | 'withdrawalMm', string> = {
  funding:
    'À faire une fois l’argent reçu par KinPay (versement, virement) : la trésorerie KinPay crédite le portefeuille de l’agent.',
  defunding: 'KinPay remet du liquide à l’agent : son solde électronique baisse d’autant.',
  deposit:
    'Le client remet le liquide à l’agent, qui lui cède sa monnaie électronique : l’agent doit avoir le solde.',
  withdrawal:
    'L’agent remet le liquide au client et récupère sa monnaie électronique ; le reçu signé est obligatoire.',
  depositMm:
    'KinPay a reçu l’argent sur son compte mobile money : indiquez la référence de l’opérateur.',
  withdrawalMm:
    'KinPay envoie l’argent sur le compte mobile money du client : indiquez la référence de l’opérateur.',
};

const PARTNER_TEXTS = {
  deposit:
    'Une demande de paiement est envoyée sur le téléphone du client : le compte est crédité dès qu’il la valide.',
  withdrawal:
    'Le compte est débité tout de suite, puis SasPay paie ce numéro ; en cas d’échec, il est remboursé automatiquement.',
};

const PHONE_RE = /^\+243\d{9}$/;

/**
 * « Ajouter de l'argent » / « Faire un retrait » (D42). Client ou marchand : chez un agent ou par
 * mobile money, frais selon la grille affichés avant la confirmation. Agent : approvisionnement ou
 * retrait d'agent. Une clé d'opération par ouverture : un double envoi ne crée qu'une transaction.
 */
@Component({
  selector: 'kp-cash-operation-dialog',
  imports: [FormsModule, DialogShellComponent, SpinnerComponent, AccountPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cash-operation.dialog.html',
  styles: `
    .co__text {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
    }
    .co__picked {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 4px 12px;
      font-size: 14px;
    }
    .co__fee {
      margin: 0;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: var(--bg);
      font-size: 14px;
    }
  `,
})
export class CashOperationDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<CashOperationData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly incoming = this.data.direction === 'IN';
  readonly title = this.incoming ? 'Ajouter de l’argent' : 'Faire un retrait';
  readonly operators = MOBILE_MONEY_OPERATORS;
  readonly operatorLabels = MOBILE_MONEY_OPERATOR_LABELS;
  readonly partnerOperators = PARTNER_OPERATORS;
  readonly mmModes: { key: MobileMoneyMode; label: string }[] = [
    { key: 'PARTNER', label: 'Via SasPay' },
    { key: 'MANUAL', label: 'Saisie manuelle' },
  ];
  readonly channels: { key: LedgerChannel; label: string }[] = [
    { key: 'AGENT', label: 'Chez un agent' },
    { key: 'MOBILE_MONEY', label: 'Mobile money' },
  ];
  readonly accountUnavailable = (a: AccountListItemDto) => cashBlocked(a, this.data.direction);
  readonly agentUnavailable = agentUnavailable;
  /** Une clé par ouverture de la fenêtre (idempotence). */
  private readonly operationKey = newOperationKey();

  readonly account = signal<WalletOwner | null>(this.data.account ?? null);
  readonly wallets = signal<WalletDto[] | null>(null);
  readonly channel = signal<LedgerChannel>('AGENT');
  readonly agent = signal<{ id: string; displayName: string } | null>(null);
  readonly operator = signal<MobileMoneyOperator | ''>('');
  readonly currency = signal('');
  readonly amount = signal('');
  readonly externalRef = signal('');
  readonly reason = signal('');
  readonly quote = signal<{ key: string; value: FeeQuoteDto } | null>(null);
  readonly submitted = signal(false);
  readonly saving = signal(false);
  /** SasPay configuré côté serveur : le mode « Via SasPay » est proposé (D45). */
  readonly partnerEnabled = signal(false);
  readonly mmMode = signal<MobileMoneyMode>('PARTNER');
  readonly phone = signal(this.data.account?.phone ? formatPhone(this.data.account.phone) : '');

  readonly mode = computed<Mode>(() => {
    const agentAccount = this.account()?.type === 'AGENT';
    if (agentAccount) return this.incoming ? 'funding' : 'defunding';
    return this.incoming ? 'deposit' : 'withdrawal';
  });
  readonly cash = computed(() => this.mode() === 'deposit' || this.mode() === 'withdrawal');
  readonly blocked = computed(() => {
    const a = this.account();
    if (!a) return null;
    const reason = cashBlocked(a, this.data.direction);
    if (reason === 'Compte bloqué') {
      return 'Ce compte est bloqué : aucune opération d’argent n’est possible.';
    }
    return reason ? 'Approvisionnement possible au niveau KYC 2 (identité validée).' : null;
  });
  /** Dépôt ou retrait mobile money envoyé par SasPay. */
  readonly viaPartner = computed(
    () =>
      this.cash() &&
      this.channel() === 'MOBILE_MONEY' &&
      this.partnerEnabled() &&
      this.mmMode() === 'PARTNER',
  );
  readonly text = computed(() => {
    const m = this.mode();
    if (this.viaPartner()) return PARTNER_TEXTS[m === 'deposit' ? 'deposit' : 'withdrawal'];
    if (this.cash() && this.channel() === 'MOBILE_MONEY') {
      return TEXTS[m === 'deposit' ? 'depositMm' : 'withdrawalMm'];
    }
    return TEXTS[m];
  });

  readonly currencies = computed(() =>
    (this.wallets() ?? []).filter(
      (w) => w.currencyActive && (!this.viaPartner() || w.currency === PARTNER_CURRENCY),
    ),
  );
  readonly wallet = computed(() => this.currencies().find((w) => w.currency === this.currency()));
  readonly amountError = computed(() => amountError(this.amount(), this.wallet()?.decimals ?? 2));
  readonly shownAmountError = computed(() =>
    this.submitted() || this.amount().trim() ? this.amountError() : null,
  );

  /** Référence : libellé et caractère obligatoire selon l'opération. */
  readonly refField = computed(() => {
    const m = this.mode();
    if (m === 'funding') return { label: 'Référence du versement', required: true };
    if (m === 'defunding') return { label: 'Référence du reçu de remise', required: true };
    if (this.channel() === 'MOBILE_MONEY') {
      return { label: 'Référence de l’opérateur', required: true };
    }
    return m === 'withdrawal'
      ? { label: 'Référence du reçu signé', required: true }
      : { label: 'Référence du reçu (facultatif)', required: false };
  });
  readonly refError = computed(() =>
    this.submitted() &&
    !this.viaPartner() &&
    this.refField().required &&
    this.externalRef().trim().length < MIN_REF
      ? `Indiquez la référence (${MIN_REF} caractères au moins).`
      : null,
  );
  readonly agentError = computed(() =>
    this.submitted() && this.cash() && this.channel() === 'AGENT' && !this.agent()
      ? 'Choisissez l’agent.'
      : null,
  );
  readonly operatorError = computed(() => {
    if (!this.submitted() || !this.cash() || this.channel() !== 'MOBILE_MONEY') return null;
    const o = this.operator();
    if (!o) return 'Choisissez l’opérateur.';
    if (this.viaPartner() && !(PARTNER_OPERATORS as readonly string[]).includes(o)) {
      return 'SasPay prend en charge M-Pesa, Orange Money et Airtel Money.';
    }
    return null;
  });
  readonly phoneError = computed(() =>
    this.submitted() && this.viaPartner() && !PHONE_RE.test(normalizePhone(this.phone()))
      ? 'Numéro congolais attendu (ex. : 099 123 4567).'
      : null,
  );

  /** Clé du devis attendu pour la saisie en cours. */
  private readonly quoteKey = computed(() => {
    if (!this.cash() || this.amountError() || !this.wallet()) return null;
    return [this.mode(), this.channel(), this.currency(), normalizeAmount(this.amount())].join('|');
  });
  readonly fee = computed(() => {
    const key = this.quoteKey();
    const q = this.quote();
    return key && q?.key === key ? q.value : null;
  });
  readonly feeTooHigh = computed(() => {
    const f = this.fee();
    return this.mode() === 'deposit' && !!f && Number(f.accountAmount) <= 0;
  });
  readonly confirmLabel = computed(
    () =>
      ({
        funding: 'Approvisionner',
        defunding: 'Enregistrer le retrait',
        deposit: this.viaPartner() ? 'Envoyer la demande' : 'Enregistrer le dépôt',
        withdrawal: this.viaPartner() ? 'Envoyer l’argent' : 'Enregistrer le retrait',
      })[this.mode()],
  );

  private quoteTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.quoteTimer));
    if (this.data.account) void this.loadWallets(this.data.account.id);
    if (this.data.account?.phone) this.detectOperator();
    void this.api
      .mobileMoneyAvailability()
      .then((a) => this.partnerEnabled.set(a.enabled))
      .catch(() => this.partnerEnabled.set(false));
    effect(() => {
      // La devise doit rester dans la liste proposée (CDF seulement via SasPay)
      const list = this.currencies();
      if (list.length && !list.some((w) => w.currency === this.currency())) {
        this.currency.set(list[0]!.currency);
      }
    });
    effect(() => {
      const key = this.quoteKey();
      clearTimeout(this.quoteTimer);
      if (key) this.quoteTimer = setTimeout(() => void this.loadQuote(key), QUOTE_DELAY_MS);
    });
  }

  money(value: string): string {
    const w = this.wallet();
    return w ? ledgerMoney(value, w.currency, w.symbol) : value;
  }

  /** Opérateur déduit du préfixe du numéro saisi. */
  detectOperator(): void {
    const guess = operatorFromPhone(normalizePhone(this.phone()));
    if (guess) this.operator.set(guess);
  }

  setPhone(value: string): void {
    this.phone.set(value);
    this.detectOperator();
  }

  pickAccount(a: AccountListItemDto): void {
    this.account.set({
      id: a.id,
      displayName: a.displayName,
      type: a.type,
      status: a.status,
      kycLevel: a.kycLevel,
      phone: a.phone,
    });
    this.setPhone(formatPhone(a.phone));
    this.submitted.set(false);
    void this.loadWallets(a.id);
  }

  changeAccount(): void {
    this.account.set(null);
    this.wallets.set(null);
  }

  private async loadWallets(id: string): Promise<void> {
    try {
      const res = await this.api.accountWallets(id);
      this.wallets.set(res.wallets);
      const active = res.wallets.filter((w) => w.currencyActive);
      if (!active.some((w) => w.currency === this.currency())) {
        this.currency.set(active[0]?.currency ?? '');
      }
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    }
  }

  private async loadQuote(key: string): Promise<void> {
    const [, channel, currency, amount] = key.split('|') as [string, LedgerChannel, string, string];
    try {
      const value = await this.api.feeQuote({
        type: this.mode() === 'deposit' ? 'DEPOSIT' : 'WITHDRAWAL',
        channel,
        currency,
        amount,
      });
      this.quote.set({ key, value });
    } catch {
      // Frais simplement non affichés : l'API les recalcule à l'enregistrement
    }
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    const a = this.account();
    const w = this.wallet();
    if (!a || !w || this.blocked()) return;
    const firstError = this.agentError()
      ? 'co-agent-search'
      : this.phoneError()
        ? 'co-phone'
        : this.operatorError()
          ? 'co-operator'
          : this.amountError()
            ? 'co-amount'
            : this.refError()
              ? 'co-ref'
              : null;
    if (firstError) {
      document.getElementById(firstError)?.focus();
      return;
    }
    const amount = normalizeAmount(this.amount());
    const externalRef = this.externalRef().trim();
    const reason = this.reason().trim() || undefined;
    const base = { currency: w.currency, amount, reason, idempotencyKey: this.operationKey };
    const mode = this.mode();
    if (this.viaPartner()) {
      await this.submitPartner(a, amount, reason);
      return;
    }
    this.saving.set(true);
    try {
      let result;
      if (mode === 'funding' || mode === 'defunding') {
        const input = { ...base, agentId: a.id, externalRef };
        result =
          mode === 'funding' ? await this.api.fundAgent(input) : await this.api.defundAgent(input);
      } else {
        const agentChannel = this.channel() === 'AGENT';
        const input = {
          ...base,
          accountId: a.id,
          channel: this.channel(),
          agentId: agentChannel ? this.agent()?.id : undefined,
          operator: agentChannel ? undefined : this.operator() || undefined,
          externalRef: externalRef || undefined,
        };
        result =
          mode === 'deposit' ? await this.api.deposit(input) : await this.api.withdraw(input);
      }
      const money = this.money(amount);
      const message = {
        funding: `${money} crédités à ${a.displayName}`,
        defunding: `retrait de ${money} remis à ${a.displayName}`,
        deposit: `dépôt de ${money} pour ${a.displayName}`,
        withdrawal: `retrait de ${money} pour ${a.displayName}`,
      }[mode];
      this.ref.close(`${result.reference} : ${message}.`);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.saving.set(false);
    }
  }

  /** Dépôt ou retrait envoyé par SasPay : l'opération suit son cours après la fermeture. */
  private async submitPartner(a: WalletOwner, amount: string, reason?: string): Promise<void> {
    const input = {
      accountId: a.id,
      currency: PARTNER_CURRENCY,
      amount,
      operator: this.operator() as PartnerOperator,
      phone: normalizePhone(this.phone()),
      reason,
      idempotencyKey: this.operationKey,
    };
    this.saving.set(true);
    try {
      const op =
        this.mode() === 'deposit'
          ? await this.api.mobileMoneyDeposit(input)
          : await this.api.mobileMoneyWithdrawal(input);
      const money = this.money(amount);
      const what = this.mode() === 'deposit' ? 'Dépôt' : 'Retrait';
      if (op.status === 'FAILED') {
        this.snackbar.error(
          `${what} de ${money} refusé : ${op.failureReason ?? 'opération non aboutie'}`,
        );
        return;
      }
      this.ref.close(
        op.status === 'SUCCESS'
          ? `${what} de ${money} pour ${a.displayName} confirmé.`
          : `${what} de ${money} pour ${a.displayName} envoyé à SasPay : en attente de confirmation.`,
      );
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.saving.set(false);
    }
  }
}
