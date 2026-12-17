import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import {
  VIRTUAL_CARD_STATUSES,
  VIRTUAL_CARD_STATUS_LABELS,
  formatDate,
  formatMoney,
  formatNumber,
  formatPhone,
} from '../../domain';
import type { CardSettingsDto, VirtualCardListResponse, VirtualCardStatus } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { CardDetailDialog, VIRTUAL_CARD_VARIANTS } from './card-detail.dialog';
import type { CardDetailData } from './card-detail.dialog';

const PAGE_SIZE = 20;
const AMOUNT = /^\d+(\.\d{1,2})?$/;

/**
 * /admin/cartes — cartes virtuelles des clients (D51, ZiiroPay) : réglages du service (Modules),
 * liste des cartes, détail avec gel, résiliation et régularisation des opérations sans réponse.
 */
@Component({
  selector: 'kp-virtual-cards-page',
  imports: [FormsModule, PageHeaderComponent, BadgeComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header
      icon="card"
      title="Cartes virtuelles"
      subtitle="Cartes Visa en dollars émises par ZiiroPay · chaque action est inscrite au journal d'audit"
    />

    <div class="page-body page-body--compact vcs">
      @if (canViewSettings()) {
        <section class="card vcs__settings" aria-labelledby="vcs-settings-title">
          <h2 id="vcs-settings-title" class="vcs__title">Réglages du service</h2>
          @if (settings(); as s) {
            @if (!s.configured) {
              <p class="alert alert--error" data-not-configured>
                Clé ZiiroPay absente du serveur (ZIIROPAY_SECRET_KEY) : le service reste fermé.
              </p>
            } @else if (s.sandbox) {
              <p class="alert alert--info" data-sandbox>
                Mode test ZiiroPay (sandbox) : les cartes créées sont fictives.
              </p>
            }
            <dl class="vcs__stats">
              <div>
                <dt>Solde principal ZiiroPay</dt>
                <dd class="tabular">
                  {{ s.mainBalance === null ? 'Inconnu' : usd(s.mainBalance) }}
                </dd>
              </div>
              <div>
                <dt>Soldes des cartes</dt>
                <dd class="tabular">{{ usd(s.cardsBalance) }}</dd>
              </div>
              <div>
                <dt>Cartes actives ou gelées</dt>
                <dd class="tabular">{{ formatNumber(s.activeCards) }}</dd>
              </div>
              <div>
                <dt>Opérations à régulariser</dt>
                <dd class="tabular" [class.vcs__warn]="s.pendingOperations > 0">
                  {{ formatNumber(s.pendingOperations) }}
                </dd>
              </div>
            </dl>
            <p class="vcs__costs">
              Coûts ZiiroPay (forfait actuel) : création {{ usd(s.issuerCosts.issue.fixed) }} +
              {{ s.issuerCosts.issue.percent }} %, recharge {{ usd(s.issuerCosts.funding.fixed) }} +
              {{ s.issuerCosts.funding.percent }} %. Les frais KinPay se règlent dans la grille des
              frais (« Activation de carte virtuelle », « Recharge de carte virtuelle »).
            </p>
            <div class="vcs__form">
              <label class="switch" [class.is-locked]="!canEditSettings()">
                <span class="switch__text">
                  <strong>Cartes ouvertes aux clients</strong>
                  <small>Rubrique « Mes cartes » de l’espace client</small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  class="switch__input"
                  [ngModel]="enabled()"
                  (ngModelChange)="enabled.set($event)"
                  [disabled]="!canEditSettings() || !s.configured"
                  aria-label="Cartes ouvertes aux clients"
                  data-enabled
                />
                <span class="switch__track" aria-hidden="true"
                  ><span class="switch__thumb"></span
                ></span>
              </label>
              <label class="switch" [class.is-locked]="!canEditSettings()">
                <span class="switch__text">
                  <strong>Plusieurs cartes par client</strong>
                  <small>Sinon une seule carte à la fois</small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  class="switch__input"
                  [ngModel]="multiple()"
                  (ngModelChange)="multiple.set($event)"
                  [disabled]="!canEditSettings()"
                  aria-label="Plusieurs cartes par client"
                  data-multiple
                />
                <span class="switch__track" aria-hidden="true"
                  ><span class="switch__thumb"></span
                ></span>
              </label>
              <div class="field">
                <label for="vcs-min-issue" class="field__label"
                  >Premier chargement minimum (USD)</label
                >
                <input
                  id="vcs-min-issue"
                  class="input"
                  inputmode="decimal"
                  [ngModel]="minIssue()"
                  (ngModelChange)="minIssue.set($event)"
                  [disabled]="!canEditSettings()"
                />
              </div>
              <div class="field">
                <label for="vcs-min-fund" class="field__label">Recharge minimum (USD)</label>
                <input
                  id="vcs-min-fund"
                  class="input"
                  inputmode="decimal"
                  [ngModel]="minFund()"
                  (ngModelChange)="minFund.set($event)"
                  [disabled]="!canEditSettings()"
                />
              </div>
            </div>
            @if (settingsError(); as e) {
              <p class="alert alert--error" role="alert">{{ e }}</p>
            }
            @if (canEditSettings()) {
              <div class="vcs__save">
                <button
                  type="button"
                  class="btn btn--primary"
                  [disabled]="saving() || !dirty()"
                  (click)="saveSettings()"
                  data-save
                >
                  @if (saving()) {
                    <kp-spinner />
                  }
                  Enregistrer
                </button>
              </div>
            }
          } @else {
            <p class="loading"><kp-spinner /> Chargement des réglages…</p>
          }
        </section>
      }

      <div class="filters" role="search" aria-label="Filtrer les cartes">
        <div class="field">
          <span class="field__label" id="vcs-status-label">Statut</span>
          <div class="chips" role="group" aria-labelledby="vcs-status-label">
            <button
              type="button"
              class="chip"
              [class.is-selected]="status() === '' && !pending()"
              [attr.aria-pressed]="status() === '' && !pending()"
              (click)="setFilter('', false)"
            >
              Toutes
            </button>
            <button
              type="button"
              class="chip"
              [class.is-selected]="pending()"
              [attr.aria-pressed]="pending()"
              (click)="setFilter('', true)"
              data-pending-filter
            >
              À régulariser
            </button>
            @for (st of statuses; track st) {
              <button
                type="button"
                class="chip"
                [class.is-selected]="status() === st"
                [attr.aria-pressed]="status() === st"
                (click)="setFilter(st, false)"
              >
                {{ statusLabels[st] }}
              </button>
            }
          </div>
        </div>
      </div>

      <div class="table-frame table-frame--stack">
        <table class="table table--stack" [attr.aria-busy]="loading()">
          <caption class="visually-hidden">
            Cartes virtuelles
          </caption>
          <thead>
            <tr>
              <th scope="col">Carte</th>
              <th scope="col">Client</th>
              <th scope="col">Statut</th>
              <th scope="col" class="num">Solde</th>
              <th scope="col">Créée le</th>
              <th scope="col" class="actions">Action</th>
            </tr>
          </thead>
          <tbody>
            @for (c of list()?.items ?? []; track c.id) {
              <tr class="row--link">
                <td>
                  <span class="tabular">•••• {{ c.last4 ?? '····' }}</span>
                  <span class="vcs__sub">{{ c.holderName }}</span>
                </td>
                <td data-label="Client">
                  {{ c.account.name }}
                  <span class="vcs__sub tabular">{{ formatPhone(c.account.phone) }}</span>
                </td>
                <td data-label="Statut">
                  <kp-badge [variant]="variants[c.status]">{{ statusLabels[c.status] }}</kp-badge>
                  @if (c.pendingOperation) {
                    <kp-badge variant="warning">Opération en attente</kp-badge>
                  }
                </td>
                <td class="num tabular" data-label="Solde">{{ usd(c.balance) }}</td>
                <td class="nowrap" data-label="Créée le">{{ formatDate(c.createdAt) }}</td>
                <td class="actions">
                  <button type="button" class="row-link" (click)="open(c.id)">Voir</button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="vcs__empty">
                  @if (loading()) {
                    <kp-spinner /> Chargement…
                  } @else {
                    Aucune carte.
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>

      @if (list(); as l) {
        @if (l.total > l.pageSize) {
          <div class="pagination">
            <span>{{ range() }}</span>
            <button
              type="button"
              class="btn btn--secondary btn--sm"
              [disabled]="page() === 1"
              (click)="goTo(-1)"
            >
              Précédent
            </button>
            <button
              type="button"
              class="btn btn--secondary btn--sm"
              [disabled]="l.page * l.pageSize >= l.total"
              (click)="goTo(1)"
            >
              Suivant
            </button>
          </div>
        }
      }
    </div>
  `,
  styles: `
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .vcs {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .vcs__settings {
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .vcs__title {
      margin: 0;
      font-size: 17px;
    }
    .vcs__stats {
      margin: 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px;
    }
    .vcs__stats div {
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--bg);
    }
    .vcs__stats dt {
      font-size: 12px;
      color: var(--text-muted);
    }
    .vcs__stats dd {
      margin: 2px 0 0;
      font-size: 17px;
      font-weight: 700;
    }
    .vcs__warn {
      color: var(--danger, #d92d20);
    }
    .vcs__costs {
      margin: 0;
      color: var(--text-muted);
      font-size: 13px;
      line-height: 1.5;
    }
    .vcs__form {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 14px;
      align-items: end;
    }
    .vcs__save {
      display: flex;
      justify-content: flex-end;
    }
    .vcs__sub {
      display: block;
      color: var(--text-muted);
      font-size: 12.5px;
    }
    .vcs__empty {
      text-align: center;
      color: var(--text-muted);
      padding: 24px;
    }
    .pagination {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 10px;
      color: var(--text-muted);
      font-size: 13.5px;
    }
  `,
})
export class VirtualCardsPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly store = inject(AuthStore);
  private readonly snackbar = inject(SnackbarService);

  readonly statuses = VIRTUAL_CARD_STATUSES;
  readonly statusLabels = VIRTUAL_CARD_STATUS_LABELS;
  readonly variants = VIRTUAL_CARD_VARIANTS;
  readonly formatDate = formatDate;
  readonly formatNumber = formatNumber;
  readonly formatPhone = formatPhone;

  readonly canViewSettings = computed(() => this.store.can('MODULES'));
  readonly canEditSettings = computed(() => this.store.can('MODULES', 'EDIT'));

  readonly settings = signal<CardSettingsDto | null>(null);
  readonly enabled = signal(false);
  readonly multiple = signal(false);
  readonly minIssue = signal('');
  readonly minFund = signal('');
  readonly saving = signal(false);
  readonly settingsError = signal<string | null>(null);
  readonly dirty = computed(() => {
    const s = this.settings();
    return (
      !!s &&
      (s.enabled !== this.enabled() ||
        s.multipleCards !== this.multiple() ||
        s.minIssueAmount !== this.minIssue().trim() ||
        s.minFundAmount !== this.minFund().trim())
    );
  });

  readonly status = signal<VirtualCardStatus | ''>('');
  readonly pending = signal(false);
  readonly page = signal(1);
  readonly list = signal<VirtualCardListResponse | null>(null);
  readonly loading = signal(true);
  readonly range = computed(() => {
    const d = this.list();
    if (!d || d.total === 0) return '';
    const first = (d.page - 1) * d.pageSize + 1;
    const last = first + d.items.length - 1;
    return `${formatNumber(first)} à ${formatNumber(last)} sur ${formatNumber(d.total)}`;
  });

  private seq = 0;

  constructor() {
    if (this.canViewSettings()) void this.loadSettings();
    void this.load();
  }

  usd(v: string): string {
    return formatMoney(v, 'USD');
  }

  setFilter(status: VirtualCardStatus | '', pending: boolean): void {
    this.status.set(status);
    this.pending.set(pending);
    this.page.set(1);
    void this.load();
  }

  goTo(delta: number): void {
    this.page.update((p) => Math.max(1, p + delta));
    void this.load();
  }

  async load(): Promise<void> {
    const seq = ++this.seq;
    this.loading.set(true);
    try {
      const data = await this.api.virtualCards({
        status: this.status() || undefined,
        pending: this.pending() || undefined,
        page: this.page(),
        pageSize: PAGE_SIZE,
      });
      if (seq === this.seq) this.list.set(data);
    } catch (err) {
      if (seq === this.seq) this.snackbar.error(toApiError(err).message);
    } finally {
      if (seq === this.seq) this.loading.set(false);
    }
  }

  async open(id: string): Promise<void> {
    const ref = this.dialog.open<string, CardDetailData>(CardDetailDialog, {
      data: {
        cardId: id,
        canEdit: this.store.can('TRANSACTIONS', 'EDIT'),
        canApprove: this.store.can('TRANSACTIONS', 'APPROVE'),
      },
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'card-detail-title',
    });
    const changed = await firstValueFrom(ref.closed);
    if (changed) {
      this.snackbar.success(changed);
      await this.load();
      if (this.canViewSettings()) await this.loadSettings();
    }
  }

  async saveSettings(): Promise<void> {
    const minIssueAmount = this.minIssue().trim().replace(',', '.');
    const minFundAmount = this.minFund().trim().replace(',', '.');
    if (!AMOUNT.test(minIssueAmount) || !AMOUNT.test(minFundAmount)) {
      this.settingsError.set('Indiquez les minimums en dollars (2 décimales au plus).');
      return;
    }
    this.settingsError.set(null);
    this.saving.set(true);
    try {
      this.apply(
        await this.api.updateCardSettings({
          enabled: this.enabled(),
          multipleCards: this.multiple(),
          minIssueAmount,
          minFundAmount,
        }),
      );
      this.snackbar.success('Réglages des cartes enregistrés.');
    } catch (err) {
      const e = toApiError(err);
      this.settingsError.set(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.saving.set(false);
    }
  }

  private async loadSettings(): Promise<void> {
    try {
      this.apply(await this.api.cardSettings());
    } catch (err) {
      this.settingsError.set(toApiError(err).message);
    }
  }

  private apply(s: CardSettingsDto): void {
    this.settings.set(s);
    this.enabled.set(s.enabled);
    this.multiple.set(s.multipleCards);
    this.minIssue.set(s.minIssueAmount);
    this.minFund.set(s.minFundAmount);
  }
}
