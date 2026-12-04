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
  ACCOUNT_STATUSES,
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_PLURAL_LABELS,
  KYC_LEVELS,
  formatDate,
  formatNumber,
  formatPhone,
} from '../../domain';
import type { AccountListResponse, AccountStatus, AccountType } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import type { AccountFilters } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { saveBlob } from '../../core/util/download';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import {
  ACCOUNT_TYPE_SLUGS,
  accountStatusVariant,
  accountTypeFromSlug,
  kycBadge,
} from './account-display';
import { CreateAccountDialog } from './create-account.dialog';
import type { CreateAccountData } from './create-account.dialog';

const PAGE_SIZE = 20;
const SEARCH_DELAY_MS = 300;

/** /admin/comptes — maquette Comptes.dc.html : onglets par type, filtres, tableau paginé côté serveur. */
@Component({
  selector: 'kp-accounts-page',
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    BadgeComponent,
    SpinnerComponent,
    AvatarComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './accounts.page.html',
  styleUrl: './accounts.page.scss',
})
export class AccountsPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly router = inject(Router);
  private readonly store = inject(AuthStore);
  private readonly snackbar = inject(SnackbarService);

  readonly types = ACCOUNT_TYPES;
  readonly typeLabels = ACCOUNT_TYPE_PLURAL_LABELS;
  readonly statuses = ACCOUNT_STATUSES;
  readonly statusLabels = ACCOUNT_STATUS_LABELS;
  readonly levels = KYC_LEVELS;
  readonly statusVariant = accountStatusVariant;
  readonly kycBadge = kycBadge;
  readonly formatDate = formatDate;
  readonly formatPhone = formatPhone;
  readonly formatNumber = formatNumber;

  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly type = signal<AccountType>(accountTypeFromSlug(this.query.get('type')));
  /** Recherche reçue dans l'adresse (« Rechercher un compte » du tableau de bord). */
  readonly q = signal(this.query.get('q')?.trim().slice(0, 100) ?? '');
  readonly status = signal<AccountStatus | ''>('');
  readonly kycLevel = signal('');
  readonly since = signal<'' | '7' | '30'>('');
  readonly page = signal(1);

  readonly data = signal<AccountListResponse | null>(null);
  readonly loading = signal(true);
  readonly exporting = signal(false);

  readonly canEdit = computed(() => this.store.can('ACCOUNTS', 'EDIT'));
  readonly filtered = computed(
    () => !!(this.q().trim() || this.status() || this.kycLevel() || this.since()),
  );
  readonly rangeLabel = computed(() => {
    const d = this.data();
    const noun = this.typeLabels[this.type()].toLowerCase();
    if (!d || d.total === 0) return '';
    const first = (d.page - 1) * d.pageSize + 1;
    const last = first + d.items.length - 1;
    return `${formatNumber(first)} à ${formatNumber(last)} sur ${formatNumber(d.total)} ${
      d.total > 1 ? noun : noun.replace(/s$/, '')
    }`;
  });
  readonly hasPrevious = computed(() => this.page() > 1);
  readonly hasNext = computed(() => {
    const d = this.data();
    return !!d && d.page * d.pageSize < d.total;
  });

  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  /** Numéro de la dernière requête : une réponse arrivée en retard est ignorée. */
  private requestSeq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
    void this.load();
  }

  slug(type: AccountType): string {
    return ACCOUNT_TYPE_SLUGS[type];
  }

  private filters(): Omit<AccountFilters, 'page' | 'pageSize'> {
    return {
      type: this.type(),
      q: this.q().trim() || undefined,
      status: this.status() || undefined,
      kycLevel: this.kycLevel() === '' ? undefined : Number(this.kycLevel()),
      since: this.since() || undefined,
    };
  }

  async load(): Promise<void> {
    const seq = ++this.requestSeq;
    this.loading.set(true);
    try {
      const data = await this.api.accounts({
        ...this.filters(),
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

  selectType(type: AccountType): void {
    if (type === this.type()) return;
    this.type.set(type);
    // L'onglet est gardé dans l'adresse (retour depuis une fiche, lien partagé).
    void this.router.navigate([], {
      queryParams: { type: ACCOUNT_TYPE_SLUGS[type] },
      replaceUrl: true,
    });
    this.applyFilters();
  }

  /** Flèches gauche / droite entre les onglets (motif ARIA « tabs »). */
  onTabKey(event: KeyboardEvent, index: number): void {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = this.types[(index + delta + this.types.length) % this.types.length]!;
    this.selectType(next);
    document.getElementById(`tab-${next}`)?.focus();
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

  resetFilters(): void {
    this.q.set('');
    this.status.set('');
    this.kycLevel.set('');
    this.since.set('');
    this.applyFilters();
  }

  goTo(delta: number): void {
    this.page.update((p) => Math.max(1, p + delta));
    void this.load();
  }

  async exportCsv(): Promise<void> {
    this.exporting.set(true);
    try {
      const blob = await this.api.accountsCsv(this.filters());
      saveBlob(
        blob,
        `comptes-${ACCOUNT_TYPE_SLUGS[this.type()]}-${new Date().toISOString().slice(0, 10)}.csv`,
      );
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.exporting.set(false);
    }
  }

  async create(): Promise<void> {
    const ref = this.dialog.open<string, CreateAccountData>(CreateAccountDialog, {
      data: { type: this.type() },
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'create-account-title',
    });
    const id = await firstValueFrom(ref.closed);
    if (id) {
      this.snackbar.success('Compte créé.');
      await this.router.navigate(['/admin/comptes', id]);
    }
  }
}
