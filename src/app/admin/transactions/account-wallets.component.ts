import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { LEDGER_TRANSACTION_TYPE_LABELS, formatDateTime } from '../../domain';
import type { AccountStatus, AccountType, AccountWalletsDto, WalletDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { LedgerOperationDialog } from './ledger-operation.dialog';
import type { LedgerOperationData, LedgerOperationMode } from './ledger-operation.dialog';
import { TransactionDetailDialog } from './transaction-detail.dialog';
import type { TransactionDetailData } from './transaction-detail.dialog';
import { LEDGER_TYPE_VARIANTS, ledgerMoney, signedAmount } from './transactions-display';

export interface WalletOwner {
  id: string;
  displayName: string;
  type: AccountType;
  status: AccountStatus;
  kycLevel: number;
}

/**
 * Bloc « Portefeuilles » de la fiche d'un compte (D41) : solde par monnaie active, dernières
 * transactions, approvisionnement d'un agent (« modifier ») et ajustement (« valider »).
 */
@Component({
  selector: 'kp-account-wallets',
  imports: [RouterLink, BadgeComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card card--roomy" aria-labelledby="wallets-title">
      <div class="card__head">
        <h2 class="card__title" id="wallets-title">Portefeuilles</h2>
        <div class="aw__actions">
          @if (canFund()) {
            <button
              type="button"
              class="btn btn--primary btn--sm"
              [disabled]="!data() || !!fundBlocked()"
              [attr.aria-describedby]="fundBlocked() ? 'aw-fund-hint' : null"
              (click)="operate('funding')"
            >
              Approvisionner
            </button>
          }
          @if (canAdjust()) {
            <button
              type="button"
              class="btn btn--secondary btn--sm"
              [disabled]="!data()"
              (click)="operate('adjustment')"
            >
              Ajuster
            </button>
          }
        </div>
      </div>
      @if (canFund() && fundBlocked(); as hint) {
        <p class="muted aw__hint" id="aw-fund-hint">{{ hint }}</p>
      }
      @if (data(); as w) {
        <ul class="aw__balances">
          @for (b of w.wallets; track b.currency) {
            <li class="aw__balance" [class.is-inactive]="!b.currencyActive">
              <span class="aw__currency">{{ b.currency }}</span>
              <strong class="tabular">{{ balance(b) }}</strong>
              @if (!b.currencyActive) {
                <span class="muted aw__note">Devise désactivée</span>
              }
            </li>
          }
        </ul>

        <div class="aw__recent-head">
          <h3 class="aw__subtitle">Dernières transactions</h3>
          @if (w.recent.length) {
            <a
              class="link-button"
              routerLink="/admin/transactions"
              [queryParams]="{ compte: account().id }"
              >Tout voir</a
            >
          }
        </div>
        @if (w.recent.length) {
          <ul class="aw__recent">
            @for (t of w.recent; track t.id) {
              <li>
                <button type="button" class="aw__tx" (click)="openTransaction(t.id)">
                  <span class="aw__tx-main">
                    <kp-badge [variant]="variants[t.type]">{{ typeLabels[t.type] }}</kp-badge>
                    <span class="aw__tx-ref">{{ t.reference }}</span>
                  </span>
                  <span class="muted aw__tx-date">{{ formatDateTime(t.createdAt) }}</span>
                  <strong
                    class="tabular aw__tx-amount"
                    [class.is-credit]="t.direction === 'CREDIT'"
                    [class.is-debit]="t.direction === 'DEBIT'"
                    >{{ signedAmount(t) }}</strong
                  >
                </button>
              </li>
            }
          </ul>
        } @else {
          <p class="muted aw__empty">Aucune transaction sur ce compte.</p>
        }
      } @else {
        <p class="loading"><kp-spinner [size]="16" /> Chargement…</p>
      }
    </section>
  `,
  styles: `
    .aw__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .aw__hint,
    .aw__empty {
      margin: 0;
      font-size: 13px;
    }
    .aw__balances {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 12px;
    }
    .aw__balance {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 14px 16px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg);
    }
    .aw__balance strong {
      font-size: 20px;
    }
    .aw__balance.is-inactive {
      opacity: 0.7;
    }
    .aw__currency {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: var(--text-muted);
    }
    .aw__note {
      font-size: 12px;
    }
    .aw__recent-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .aw__subtitle {
      margin: 0;
      font-size: 13px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted);
    }
    .aw__recent {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .aw__tx {
      width: 100%;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 16px;
      padding: 10px 4px;
      border: 0;
      border-bottom: 1px solid var(--divider);
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }
    .aw__tx:hover .aw__tx-ref {
      color: var(--primary);
    }
    .aw__tx:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .aw__tx-main {
      flex: 1 1 240px;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .aw__tx-ref {
      font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
      font-size: 13px;
      font-weight: 600;
    }
    .aw__tx-date {
      font-size: 13px;
    }
    .aw__tx-amount {
      min-width: 140px;
      text-align: right;
    }
    .aw__tx-amount.is-credit {
      color: var(--success-text);
    }
    .aw__tx-amount.is-debit {
      color: var(--danger-text);
    }
  `,
})
export class AccountWalletsComponent {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly store = inject(AuthStore);
  private readonly snackbar = inject(SnackbarService);

  readonly account = input.required<WalletOwner>();
  /** Une opération a été enregistrée : la fiche recharge son historique. */
  readonly changed = output<void>();

  readonly typeLabels = LEDGER_TRANSACTION_TYPE_LABELS;
  readonly variants = LEDGER_TYPE_VARIANTS;
  readonly formatDateTime = formatDateTime;
  readonly signedAmount = signedAmount;

  readonly data = signal<AccountWalletsDto | null>(null);

  /** Approvisionnement : agents seulement, « Transactions : modifier ». */
  readonly canFund = computed(
    () => this.account().type === 'AGENT' && this.store.can('TRANSACTIONS', 'EDIT'),
  );
  readonly canAdjust = computed(() => this.store.can('TRANSACTIONS', 'APPROVE'));
  /** Seul un agent actif de niveau KYC 2 peut être approvisionné. */
  readonly fundBlocked = computed(() => {
    const a = this.account();
    if (a.status !== 'ACTIVE') return 'Approvisionnement impossible : le compte est bloqué.';
    if (a.kycLevel < 2) return 'Approvisionnement possible au niveau KYC 2 (identité validée).';
    return null;
  });

  constructor() {
    // Rechargé quand la fiche se recharge (nouvel objet compte)
    effect(() => {
      const id = this.account().id;
      untracked(() => void this.load(id));
    });
  }

  private async load(id: string): Promise<void> {
    try {
      this.data.set(await this.api.accountWallets(id));
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    }
  }

  balance(w: WalletDto): string {
    return ledgerMoney(w.balance, w.currency, w.symbol);
  }

  async operate(mode: LedgerOperationMode): Promise<void> {
    const a = this.account();
    const data = this.data();
    if (!data) return;
    const ref = this.dialog.open<string, LedgerOperationData>(LedgerOperationDialog, {
      data: {
        mode,
        account: { id: a.id, displayName: a.displayName, type: a.type },
        wallets: data.wallets,
      },
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'ledger-operation-title',
    });
    await this.after(await firstValueFrom(ref.closed));
  }

  async openTransaction(transactionId: string): Promise<void> {
    const ref = this.dialog.open<string, TransactionDetailData>(TransactionDetailDialog, {
      data: { transactionId, canReverse: this.canAdjust(), canViewAccounts: false },
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'transaction-detail-title',
    });
    await this.after(await firstValueFrom(ref.closed));
  }

  /** Après une opération : message ; la fiche recharge son historique et ces soldes. */
  private async after(result: string | undefined): Promise<void> {
    if (!result) return;
    this.snackbar.success(result);
    // La fiche se recharge : le nouveau compte reçu recharge aussi les soldes
    this.changed.emit();
  }
}
