import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  ACCOUNT_TYPE_LABELS,
  LEDGER_TRANSACTION_TYPES,
  LEDGER_TRANSACTION_TYPE_LABELS,
  formatDateTime,
  formatNumber,
} from '../../domain';
import type {
  CashDirection,
  LedgerTransactionListResponse,
  LedgerTransactionType,
} from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { CashOperationDialog } from './cash-operation.dialog';
import type { CashOperationData } from './cash-operation.dialog';
import { LedgerCheckDialog } from './ledger-check.dialog';
import { TransactionDetailDialog } from './transaction-detail.dialog';
import type { TransactionDetailData } from './transaction-detail.dialog';
import {
  LEDGER_TYPE_VARIANTS,
  ledgerMoney,
  signedAmount,
  transactionNote,
} from './transactions-display';

const PAGE_SIZE = 20;
const SEARCH_DELAY_MS = 300;

/**
 * /admin/transactions — grand livre (D41) : toutes les transactions, filtres, détail avec les
 * écritures, contre-passation (« valider ») et contrôle d'équilibre à la demande ; « Ajouter de
 * l'argent » et « Faire un retrait » (D42, « modifier », le compte se choisit dans la fenêtre).
 * ?compte=<id> limite la liste à un compte (lien « Tout voir » de la fiche).
 */
@Component({
  selector: 'kp-transactions-page',
  imports: [FormsModule, PageHeaderComponent, BadgeComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transactions.page.html',
  styleUrl: './transactions.page.scss',
})
export class TransactionsPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly router = inject(Router);
  private readonly store = inject(AuthStore);
  private readonly snackbar = inject(SnackbarService);

  readonly types = LEDGER_TRANSACTION_TYPES;
  readonly typeLabels = LEDGER_TRANSACTION_TYPE_LABELS;
  readonly accountTypeLabels = ACCOUNT_TYPE_LABELS;
  readonly variants = LEDGER_TYPE_VARIANTS;
  readonly formatDateTime = formatDateTime;
  readonly signedAmount = signedAmount;
  readonly transactionNote = transactionNote;
  readonly ledgerMoney = ledgerMoney;

  readonly q = signal('');
  readonly type = signal<LedgerTransactionType | ''>('');
  readonly currency = signal('');
  readonly from = signal('');
  readonly to = signal('');
  readonly accountId = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('compte') ?? '');
  readonly page = signal(1);
  readonly data = signal<LedgerTransactionListResponse | null>(null);
  readonly loading = signal(true);
  /** Devises du filtre (monnaies actives), si « Devises : voir ». */
  readonly currencies = signal<string[]>([]);

  readonly canReverse = computed(() => this.store.can('TRANSACTIONS', 'APPROVE'));
  /** Le compte se cherche dans la fenêtre : il faut aussi « Comptes : voir ». */
  readonly canOperate = computed(
    () => this.store.can('TRANSACTIONS', 'EDIT') && this.store.can('ACCOUNTS'),
  );
  readonly canViewAccounts = computed(() => this.store.can('ACCOUNTS'));
  readonly filtered = computed(
    () => !!(this.q() || this.type() || this.currency() || this.from() || this.to()),
  );
  /** Nom du compte filtré, repris de la première transaction. */
  readonly accountName = computed(() => this.data()?.items[0]?.account?.displayName ?? null);
  readonly range = computed(() => {
    const d = this.data();
    if (!d || d.total === 0) return '';
    const first = (d.page - 1) * d.pageSize + 1;
    const last = first + d.items.length - 1;
    const noun = d.total > 1 ? 'transactions' : 'transaction';
    return `${formatNumber(first)} à ${formatNumber(last)} sur ${formatNumber(d.total)} ${noun}`;
  });
  readonly hasNext = computed(() => {
    const d = this.data();
    return !!d && d.page * d.pageSize < d.total;
  });

  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private requestSeq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
    void this.load();
    if (this.store.can('CURRENCIES')) void this.loadCurrencies();
  }

  private async loadCurrencies(): Promise<void> {
    try {
      const settings = await this.api.settings();
      this.currencies.set(
        (settings.currencies ?? [])
          .filter((c) => c.kind === 'FIAT' && c.isActive)
          .map((c) => c.code),
      );
    } catch {
      // Filtre par devise simplement absent
    }
  }

  async load(): Promise<void> {
    const seq = ++this.requestSeq;
    this.loading.set(true);
    try {
      const data = await this.api.transactions({
        q: this.q().trim() || undefined,
        type: this.type() || undefined,
        currency: this.currency() || undefined,
        accountId: this.accountId() || undefined,
        from: this.from() || undefined,
        to: this.to() || undefined,
        page: this.page(),
        pageSize: PAGE_SIZE,
      });
      if (seq === this.requestSeq) this.data.set(data);
    } catch (err) {
      if (seq === this.requestSeq) this.snackbar.error(toApiError(err).message);
    } finally {
      if (seq === this.requestSeq) this.loading.set(false);
    }
  }

  onSearch(value: string): void {
    this.q.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyFilters(), SEARCH_DELAY_MS);
  }

  applyFilters(): void {
    clearTimeout(this.searchTimer);
    this.page.set(1);
    void this.load();
  }

  clearAccount(): void {
    this.accountId.set('');
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    this.applyFilters();
  }

  goTo(delta: number): void {
    this.page.update((p) => Math.max(1, p + delta));
    void this.load();
  }

  async open(transactionId: string): Promise<void> {
    const ref = this.dialog.open<string, TransactionDetailData>(TransactionDetailDialog, {
      data: {
        transactionId,
        canReverse: this.canReverse(),
        canViewAccounts: this.canViewAccounts(),
      },
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'transaction-detail-title',
    });
    const result = await firstValueFrom(ref.closed);
    if (result) {
      this.snackbar.success(result);
      await this.load();
    }
  }

  async cash(direction: CashDirection): Promise<void> {
    const ref = this.dialog.open<string, CashOperationData>(CashOperationDialog, {
      data: { direction },
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'cash-operation-title',
    });
    const result = await firstValueFrom(ref.closed);
    if (result) {
      this.snackbar.success(result);
      this.page.set(1);
      await this.load();
    }
  }

  check(): void {
    this.dialog.open(LedgerCheckDialog, {
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'ledger-check-title',
    });
  }
}
