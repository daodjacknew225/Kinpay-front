import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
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
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { CardDetailDialog, VIRTUAL_CARD_VARIANTS } from './card-detail.dialog';
import type { CardDetailData } from './card-detail.dialog';

const PAGE_SIZE = 20;
const AMOUNT = /^\d+(\.\d{1,2})?$/;

/** État de la liaison avec ZiiroPay, affiché en pastille. */
interface IssuerState {
  tone: 'ok' | 'warn' | 'danger';
  label: string;
  hint: string;
}

/**
 * /admin/cartes — cartes virtuelles des clients (D51, ZiiroPay) : réglages du service (Modules),
 * liste des cartes, détail avec gel, résiliation et régularisation des opérations sans réponse.
 */
@Component({
  selector: 'kp-virtual-cards-page',
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    BadgeComponent,
    IconComponent,
    SpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header
      icon="card"
      title="Cartes virtuelles"
      subtitle="Cartes Visa en dollars · chaque action est inscrite au journal d'audit"
    />

    <div class="page-body page-body--compact vcs">
      @if (canViewSettings()) {
        <section class="card vcs__settings" aria-labelledby="vcs-settings-title">
          <header class="vcs__head">
            <div>
              <h2 id="vcs-settings-title" class="vcs__title">Réglages du service</h2>
              <p class="vcs__lead">
                Ouverture aux clients, montants minimums et état de l’émetteur.
              </p>
            </div>
            @if (settings(); as s) {
              <div class="vcs__pills">
                @if (issuer(); as i) {
                  <span class="pill" [class]="'pill pill--' + i.tone" [title]="i.hint" data-issuer>
                    <span class="pill__dot" aria-hidden="true"></span>{{ i.label }}
                  </span>
                }
                <span
                  class="pill"
                  [class]="s.enabled ? 'pill pill--ok' : 'pill pill--neutral'"
                  data-service
                >
                  <span class="pill__dot" aria-hidden="true"></span>
                  {{ s.enabled ? 'Service ouvert' : 'Service fermé' }}
                </span>
              </div>
            }
          </header>

          @if (settings(); as s) {
            @if (!s.configured) {
              <p class="alert alert--error" data-not-configured>
                Clé de l’émetteur absente du serveur : le service reste fermé.
              </p>
            }

            <ul class="vcs__tiles" role="list">
              <li class="tile">
                <span class="tile__icon tile__icon--blue" aria-hidden="true"
                  ><kp-icon name="coins" [size]="20"
                /></span>
                <span class="tile__text">
                  <span class="tile__label">Solde chez l’émetteur</span>
                  <strong
                    class="tile__value tabular"
                    [class.tile__value--muted]="s.mainBalance === null"
                    >{{ s.mainBalance === null ? 'Inconnu' : usd(s.mainBalance) }}</strong
                  >
                </span>
              </li>
              <li class="tile">
                <span class="tile__icon tile__icon--violet" aria-hidden="true"
                  ><kp-icon name="card" [size]="20"
                /></span>
                <span class="tile__text">
                  <span class="tile__label">Soldes des cartes</span>
                  <strong class="tile__value tabular">{{ usd(s.cardsBalance) }}</strong>
                </span>
              </li>
              <li class="tile">
                <span class="tile__icon tile__icon--green" aria-hidden="true"
                  ><kp-icon name="shield-check" [size]="20"
                /></span>
                <span class="tile__text">
                  <span class="tile__label">Cartes actives ou gelées</span>
                  <strong class="tile__value tabular">{{ formatNumber(s.activeCards) }}</strong>
                </span>
              </li>
              <li class="tile" [class.tile--alert]="s.pendingOperations > 0" data-to-resolve>
                <span
                  class="tile__icon"
                  [class.tile__icon--orange]="s.pendingOperations > 0"
                  [class.tile__icon--grey]="s.pendingOperations === 0"
                  aria-hidden="true"
                  ><kp-icon name="alert" [size]="20"
                /></span>
                <span class="tile__text">
                  <span class="tile__label">Opérations à régulariser</span>
                  <strong class="tile__value tabular">{{
                    formatNumber(s.pendingOperations)
                  }}</strong>
                </span>
              </li>
            </ul>

            <div class="vcs__grid">
              <fieldset class="block" [disabled]="!canEditSettings()">
                <legend class="block__title">Ouverture du service</legend>
                <label class="switch" [class.is-locked]="!canEditSettings() || !s.configured">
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
              </fieldset>

              <fieldset class="block" [disabled]="!canEditSettings()">
                <legend class="block__title">Montants minimums</legend>
                <div class="block__fields">
                  <div class="field">
                    <label for="vcs-min-issue" class="field__label">Premier chargement</label>
                    <span class="affix">
                      <input
                        id="vcs-min-issue"
                        class="input affix__input"
                        inputmode="decimal"
                        [ngModel]="minIssue()"
                        (ngModelChange)="minIssue.set($event)"
                      />
                      <span class="affix__unit" aria-hidden="true">$</span>
                    </span>
                  </div>
                  <div class="field">
                    <label for="vcs-min-fund" class="field__label">Recharge</label>
                    <span class="affix">
                      <input
                        id="vcs-min-fund"
                        class="input affix__input"
                        inputmode="decimal"
                        [ngModel]="minFund()"
                        (ngModelChange)="minFund.set($event)"
                      />
                      <span class="affix__unit" aria-hidden="true">$</span>
                    </span>
                  </div>
                </div>
                <p class="block__hint">En dollars, chargés sur la carte, frais KinPay en plus.</p>
              </fieldset>

              <aside class="costs" aria-labelledby="vcs-costs-title">
                <h3 class="block__title" id="vcs-costs-title">
                  Coûts de l’émetteur (forfait actuel)
                </h3>
                <dl class="costs__list">
                  <div>
                    <dt>Création d’une carte</dt>
                    <dd class="tabular">
                      {{ usd(s.issuerCosts.issue.fixed) }} + {{ s.issuerCosts.issue.percent }} %
                    </dd>
                  </div>
                  <div>
                    <dt>Chaque recharge</dt>
                    <dd class="tabular">
                      {{ usd(s.issuerCosts.funding.fixed) }} + {{ s.issuerCosts.funding.percent }} %
                    </dd>
                  </div>
                </dl>
                <p class="block__hint">
                  Vos frais KinPay (« Activation » et « Recharge de carte virtuelle ») doivent les
                  couvrir.
                </p>
                @if (canViewFees()) {
                  <a class="costs__link" routerLink="/admin/parametres" data-fees-link>
                    Régler les frais KinPay <kp-icon name="arrow-right" [size]="14" />
                  </a>
                }
              </aside>
            </div>

            @if (settingsError(); as e) {
              <p class="alert alert--error" role="alert">{{ e }}</p>
            }
            @if (canEditSettings()) {
              <footer class="savebar" [class.is-dirty]="dirty()">
                <span class="savebar__state" data-save-state>
                  @if (dirty()) {
                    <span class="savebar__dot" aria-hidden="true"></span> Modifications non
                    enregistrées
                  } @else {
                    <kp-icon name="check" [size]="16" /> Réglages à jour
                  }
                </span>
                @if (dirty()) {
                  <button
                    type="button"
                    class="btn btn--secondary"
                    [disabled]="saving()"
                    (click)="resetSettings()"
                    data-reset
                  >
                    Annuler
                  </button>
                }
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
              </footer>
            }
          } @else if (settingsError(); as e) {
            <p class="alert alert--error" role="alert">{{ e }}</p>
          } @else {
            <p class="loading"><kp-spinner /> Chargement des réglages…</p>
          }
        </section>
      }

      <section class="card vcs__cards" aria-labelledby="vcs-list-title">
        <header class="vcs__head">
          <div>
            <h2 id="vcs-list-title" class="vcs__title">Cartes des clients</h2>
            @if (list(); as l) {
              <p class="vcs__lead">{{ summary() }}</p>
            }
          </div>
        </header>

        <div class="chips" role="group" aria-label="Filtrer par statut">
          <button
            type="button"
            class="chip"
            [class.is-selected]="status() === '' && !pending()"
            [attr.aria-pressed]="status() === '' && !pending()"
            (click)="setFilter('', false)"
          >
            Toutes <span class="chip__count">{{ formatNumber(allCount()) }}</span>
          </button>
          <button
            type="button"
            class="chip"
            [class.chip--alert]="(list()?.toResolve ?? 0) > 0"
            [class.is-selected]="pending()"
            [attr.aria-pressed]="pending()"
            (click)="setFilter('', true)"
            data-pending-filter
          >
            À régulariser
            <span class="chip__count">{{ formatNumber(list()?.toResolve ?? 0) }}</span>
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
              <span class="chip__count">{{ formatNumber(list()?.counts?.[st] ?? 0) }}</span>
            </button>
          }
        </div>

        @if (!loading() && (list()?.items?.length ?? 0) === 0) {
          <div class="vcs__empty" data-empty>
            <span class="vcs__empty-icon" aria-hidden="true"
              ><kp-icon name="card" [size]="28"
            /></span>
            <strong>{{ emptyTitle() }}</strong>
            <span>{{ emptyText() }}</span>
          </div>
        } @else {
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
                      <span class="vcs__card">
                        <span class="vcs__mini" aria-hidden="true"></span>
                        <span>
                          <span class="tabular vcs__last4">•••• {{ c.last4 ?? '····' }}</span>
                          <span class="vcs__sub">{{ c.holderName }}</span>
                        </span>
                      </span>
                    </td>
                    <td data-label="Client">
                      {{ c.account.name }}
                      <span class="vcs__sub tabular">{{ formatPhone(c.account.phone) }}</span>
                    </td>
                    <td data-label="Statut">
                      <span class="vcs__badges">
                        <kp-badge [variant]="variants[c.status]">{{
                          statusLabels[c.status]
                        }}</kp-badge>
                        @if (c.pendingOperation) {
                          <kp-badge variant="warning">Opération en attente</kp-badge>
                        }
                      </span>
                    </td>
                    <td class="num tabular" data-label="Solde">{{ usd(c.balance) }}</td>
                    <td class="nowrap" data-label="Créée le">{{ formatDate(c.createdAt) }}</td>
                    <td class="actions">
                      <button
                        type="button"
                        class="row-link"
                        [attr.aria-label]="
                          'Voir la carte •••• ' + (c.last4 ?? '') + ' de ' + c.account.name
                        "
                        (click)="open(c.id)"
                      >
                        Voir <kp-icon name="chevron-right" [size]="14" />
                      </button>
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
        }
      </section>
    </div>
  `,
  styles: `
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .vcs {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .vcs__settings,
    .vcs__cards {
      padding: 22px 24px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .vcs__head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    .vcs__title {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
    }
    .vcs__lead {
      margin: 4px 0 0;
      color: var(--text-muted);
      font-size: 13.5px;
    }

    /* Pastilles d'état */
    .vcs__pills {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 32px;
      padding: 0 12px;
      border-radius: var(--radius-pill);
      font-size: 13px;
      font-weight: 600;
      border: 1px solid transparent;
    }
    .pill__dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: currentColor;
    }
    .pill--ok {
      color: var(--success-text);
      background: var(--success-bg);
      border-color: rgba(15, 107, 65, 0.18);
    }
    .pill--warn {
      color: var(--warning-text);
      background: var(--warning-bg);
      border-color: var(--warning-border);
    }
    .pill--danger {
      color: var(--danger-text);
      background: var(--danger-bg);
      border-color: var(--danger-border);
    }
    .pill--neutral {
      color: var(--text-body);
      background: var(--bg);
      border-color: var(--border);
    }
    .pill--neutral .pill__dot {
      background: var(--placeholder-border);
    }

    /* Tuiles de chiffres */
    .vcs__tiles {
      margin: 0;
      padding: 0;
      list-style: none;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
    }
    .tile {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 14px 16px;
      border-radius: 14px;
      background: var(--surface);
      border: 1px solid var(--border);
    }
    .tile--alert {
      background: var(--warning-bg);
      border-color: var(--warning-border);
    }
    .tile__icon {
      flex: none;
      width: 42px;
      height: 42px;
      border-radius: 12px;
      display: grid;
      place-items: center;
    }
    .tile__icon--blue {
      color: var(--primary);
      background: var(--primary-soft);
    }
    .tile__icon--violet {
      color: #4b32c3;
      background: #eeeafd;
    }
    .tile__icon--green {
      color: var(--success-text);
      background: var(--success-bg);
    }
    .tile__icon--orange {
      color: var(--warning-text);
      background: #ffe6bf;
    }
    .tile__icon--grey {
      color: var(--text-muted);
      background: var(--bg);
    }
    .tile__text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .tile__label {
      font-size: 12.5px;
      color: var(--text-muted);
    }
    .tile__value {
      font-size: 20px;
      font-weight: 700;
      color: var(--text);
    }
    .tile__value--muted {
      color: var(--text-muted);
      font-size: 17px;
    }

    /* Blocs de réglages */
    .vcs__grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
      align-items: stretch;
    }
    @media (max-width: 1100px) {
      .vcs__grid {
        grid-template-columns: 1fr 1fr;
      }
      .costs {
        grid-column: 1 / -1;
      }
    }
    @media (max-width: 700px) {
      .vcs__grid {
        grid-template-columns: 1fr;
      }
    }
    .block,
    .costs {
      margin: 0;
      min-width: 0;
      padding: 16px;
      border: 1px solid var(--border);
      border-radius: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .block__title {
      margin: 0 0 2px;
      padding: 0;
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
    }
    legend.block__title {
      float: left;
      width: 100%;
    }
    .block__fields {
      clear: both;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    .block__hint {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.5;
      color: var(--text-muted);
    }
    .affix {
      position: relative;
      display: block;
    }
    .affix__input {
      width: 100%;
      padding-right: 34px;
    }
    .affix__unit {
      position: absolute;
      right: 12px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--text-muted);
      font-weight: 600;
      pointer-events: none;
    }
    .costs {
      background: var(--bg);
      border-color: var(--divider);
    }
    .costs__list {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .costs__list div {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 13.5px;
    }
    .costs__list dt {
      color: var(--text-body);
    }
    .costs__list dd {
      margin: 0;
      font-weight: 700;
    }
    .costs__link {
      margin-top: auto;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--primary);
      text-decoration: none;
    }
    .costs__link:hover {
      text-decoration: underline;
    }

    /* Barre d'enregistrement */
    .savebar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 10px;
      padding-top: 16px;
      border-top: 1px solid var(--divider);
    }
    .savebar__state {
      margin-right: auto;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 13.5px;
      color: var(--success-text);
    }
    .savebar.is-dirty .savebar__state {
      color: var(--warning-text);
      font-weight: 600;
    }
    .savebar__dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--warning-dot);
    }

    /* Liste */
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .chip--alert .chip__count {
      min-width: 20px;
      padding: 1px 7px;
      border-radius: var(--radius-pill);
      color: #fff;
      background: var(--warning-dot);
      text-align: center;
    }
    .vcs__card {
      display: inline-flex;
      align-items: center;
      gap: 12px;
    }
    .vcs__mini {
      flex: none;
      width: 38px;
      height: 26px;
      border-radius: 6px;
      background: linear-gradient(135deg, #2f6df0 0%, #1a4fc4 55%, #102f86 100%);
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18);
      position: relative;
    }
    .vcs__mini::after {
      content: '';
      position: absolute;
      left: 6px;
      top: 8px;
      width: 9px;
      height: 7px;
      border-radius: 2px;
      background: #f3c969;
    }
    .vcs__last4 {
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .vcs__sub {
      display: block;
      color: var(--text-muted);
      font-size: 12.5px;
    }
    .vcs__badges {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .row-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .vcs__empty {
      padding: 36px 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      text-align: center;
      color: var(--text-muted);
      font-size: 14px;
      border: 1px dashed var(--border);
      border-radius: 14px;
    }
    .vcs__empty strong {
      color: var(--text);
      font-size: 16px;
    }
    .vcs__empty-icon {
      width: 56px;
      height: 56px;
      margin-bottom: 6px;
      border-radius: 16px;
      display: grid;
      place-items: center;
      color: var(--primary);
      background: var(--primary-soft);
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
  readonly canViewFees = computed(() => this.store.can('FEES'));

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

  /** Liaison avec ZiiroPay : clé absente, solde illisible (émetteur injoignable) ou connecté. */
  readonly issuer = computed<IssuerState | null>(() => {
    const s = this.settings();
    if (!s) return null;
    if (!s.configured) {
      return { tone: 'danger', label: 'Émetteur : non configuré', hint: 'Clé absente du serveur' };
    }
    if (s.mainBalance === null) {
      return {
        tone: 'warn',
        label: 'Émetteur : injoignable',
        hint: 'Solde illisible pour le moment : rechargez la page dans un instant',
      };
    }
    return { tone: 'ok', label: 'Émetteur : connecté', hint: 'Clé acceptée par l’émetteur' };
  });

  readonly status = signal<VirtualCardStatus | ''>('');
  readonly pending = signal(false);
  readonly page = signal(1);
  readonly list = signal<VirtualCardListResponse | null>(null);
  readonly loading = signal(true);
  readonly allCount = computed(() => {
    const c = this.list()?.counts;
    return c ? Object.values(c).reduce((sum, n) => sum + n, 0) : 0;
  });
  readonly summary = computed(() => {
    const n = this.allCount();
    const r = this.list()?.toResolve ?? 0;
    const cards = n === 0 ? 'Aucune carte' : `${formatNumber(n)} carte${n > 1 ? 's' : ''}`;
    return r > 0 ? `${cards} · ${formatNumber(r)} à régulariser` : cards;
  });
  readonly emptyTitle = computed(() =>
    this.status() || this.pending() ? 'Aucune carte dans ce filtre' : 'Aucune carte pour l’instant',
  );
  readonly emptyText = computed(() => {
    if (this.pending()) return 'Aucune opération n’attend de réponse de l’émetteur.';
    if (this.status()) return 'Choisissez un autre statut pour voir les autres cartes.';
    return 'Les cartes activées par les clients depuis leur espace apparaîtront ici.';
  });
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

  resetSettings(): void {
    const s = this.settings();
    if (s) this.apply(s);
    this.settingsError.set(null);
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
