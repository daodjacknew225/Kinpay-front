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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  FEE_PAYER_LABELS,
  NFC_CHIP_STATUSES,
  NFC_CHIP_STATUS_LABELS,
  NFC_TRANSACTION_STATUSES,
  NFC_TRANSACTION_STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNfcUid,
  formatNumber,
  formatPhone,
} from '../../domain';
import type {
  NfcChipListResponse,
  NfcChipStatus,
  NfcTransactionListResponse,
  NfcTransactionStatus,
} from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { ManageChipDialog } from './manage-chip.dialog';
import type { ManageChipData } from './manage-chip.dialog';
import { NFC_STATUS_VARIANTS, NFC_TRANSACTION_VARIANTS } from './nfc-display';
import { RegisterChipDialog } from './register-chip.dialog';
import type { RegisterChipData } from './register-chip.dialog';

type View = 'puces' | 'transactions' | 'frais';
type Period = '' | '7' | '30';

const VIEWS: { key: View; label: string }[] = [
  { key: 'puces', label: 'Puces' },
  { key: 'transactions', label: 'Transactions' },
  { key: 'frais', label: 'Frais prélevés' },
];
const PAGE_SIZE = 20;
const SEARCH_DELAY_MS = 300;

/**
 * /admin/nfc — gestion des puces NFC des clients (D34) : puces (identifiant, statut, actions),
 * transactions et frais prélevés (vides tant que le moteur de paiement n'existe pas, phase 2).
 */
@Component({
  selector: 'kp-nfc-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, BadgeComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nfc.page.html',
  styleUrl: './nfc.page.scss',
})
export class NfcPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly router = inject(Router);
  private readonly store = inject(AuthStore);
  private readonly snackbar = inject(SnackbarService);

  readonly views = VIEWS;
  readonly chipStatuses = NFC_CHIP_STATUSES;
  readonly chipStatusLabels = NFC_CHIP_STATUS_LABELS;
  readonly chipVariants = NFC_STATUS_VARIANTS;
  readonly txStatuses = NFC_TRANSACTION_STATUSES;
  readonly txStatusLabels = NFC_TRANSACTION_STATUS_LABELS;
  readonly txVariants = NFC_TRANSACTION_VARIANTS;
  readonly payerLabels = FEE_PAYER_LABELS;
  readonly formatUid = formatNfcUid;
  readonly formatPhone = formatPhone;
  readonly formatDate = formatDate;
  readonly formatDateTime = formatDateTime;
  readonly formatNumber = formatNumber;

  readonly view = signal<View>(
    (inject(ActivatedRoute).snapshot.queryParamMap.get('vue') as View | null) ?? 'puces',
  );

  // Puces
  readonly q = signal('');
  readonly chipStatus = signal<NfcChipStatus | ''>('');
  readonly chipPage = signal(1);
  readonly chips = signal<NfcChipListResponse | null>(null);

  // Transactions et frais
  readonly txStatus = signal<NfcTransactionStatus | ''>('');
  readonly period = signal<Period>('');
  readonly txPage = signal(1);
  readonly transactions = signal<NfcTransactionListResponse | null>(null);

  readonly loading = signal(true);

  readonly canEdit = computed(() => this.store.can('NFC', 'EDIT'));
  readonly canViewAccounts = computed(() => this.store.can('ACCOUNTS'));
  readonly canViewCurrencies = computed(() => this.store.can('CURRENCIES'));
  readonly chipTotal = computed(() => {
    const c = this.chips()?.counts;
    return c ? Object.values(c).reduce((s, n) => s + n, 0) : 0;
  });
  readonly chipRange = computed(() => this.range(this.chips(), 'puce'));
  readonly txRange = computed(() =>
    this.range(this.transactions(), this.view() === 'frais' ? 'paiement avec frais' : 'paiement'),
  );

  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private requestSeq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
    if (!VIEWS.some((v) => v.key === this.view())) this.view.set('puces');
    void this.load();
  }

  private range(
    d: { page: number; pageSize: number; total: number; items: unknown[] } | null,
    noun: string,
  ): string {
    if (!d || d.total === 0) return '';
    const first = (d.page - 1) * d.pageSize + 1;
    const last = first + d.items.length - 1;
    const plural = d.total > 1 ? noun.replace(/^(\S+)/, '$1s') : noun;
    return `${formatNumber(first)} à ${formatNumber(last)} sur ${formatNumber(d.total)} ${plural}`;
  }

  selectView(view: View): void {
    if (view === this.view()) return;
    this.view.set(view);
    void this.router.navigate([], { queryParams: { vue: view }, replaceUrl: true });
    void this.load();
  }

  onTabKey(event: KeyboardEvent, index: number): void {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = VIEWS[(index + delta + VIEWS.length) % VIEWS.length]!.key;
    this.selectView(next);
    document.getElementById(`nfc-tab-${next}`)?.focus();
  }

  async load(): Promise<void> {
    const seq = ++this.requestSeq;
    this.loading.set(true);
    try {
      if (this.view() === 'puces') {
        const data = await this.api.nfcChips({
          q: this.q().trim() || undefined,
          status: this.chipStatus() || undefined,
          page: this.chipPage(),
          pageSize: PAGE_SIZE,
        });
        if (seq === this.requestSeq) this.chips.set(data);
      } else {
        const days = this.period();
        const data = await this.api.nfcTransactions({
          status: this.view() === 'frais' ? undefined : this.txStatus() || undefined,
          withFees: this.view() === 'frais' ? true : undefined,
          from: days ? new Date(Date.now() - Number(days) * 86_400_000).toISOString() : undefined,
          page: this.txPage(),
          pageSize: PAGE_SIZE,
        });
        if (seq === this.requestSeq) this.transactions.set(data);
      }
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

  setChipStatus(status: NfcChipStatus | ''): void {
    this.chipStatus.set(status);
    this.applyFilters();
  }

  applyFilters(): void {
    clearTimeout(this.searchTimer);
    this.chipPage.set(1);
    this.txPage.set(1);
    void this.load();
  }

  goTo(delta: number): void {
    if (this.view() === 'puces') this.chipPage.update((p) => Math.max(1, p + delta));
    else this.txPage.update((p) => Math.max(1, p + delta));
    void this.load();
  }

  hasNext(d: { page: number; pageSize: number; total: number } | null): boolean {
    return !!d && d.page * d.pageSize < d.total;
  }

  money(value: string, currency: string): string {
    return formatMoney(value, currency, undefined, 8);
  }

  async register(): Promise<void> {
    const ref = this.dialog.open<string, RegisterChipData>(RegisterChipDialog, {
      data: {},
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'register-chip-title',
    });
    await this.afterDialog(ref.closed);
  }

  async manage(chipId: string): Promise<void> {
    const ref = this.dialog.open<string, ManageChipData>(ManageChipDialog, {
      data: { chipId, canEdit: this.canEdit(), canViewAccounts: this.canViewAccounts() },
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'manage-chip-title',
    });
    await this.afterDialog(ref.closed);
  }

  private async afterDialog(closed: Parameters<typeof firstValueFrom<string | undefined>>[0]) {
    const result = await firstValueFrom(closed);
    if (result) {
      this.snackbar.success(result);
      await this.load();
    }
  }
}
