import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SpaceMonthTotalsDto, SpaceWalletsDto, WalletDto } from '../domain';
import { toApiError } from '../core/api/api-error';
import { SpaceApiService } from '../core/space/space-api.service';
import { SpaceStore } from '../core/space/space.store';
import { CurrencyLogoComponent } from '../shared/ui/currency-logo.component';
import { IconComponent } from '../shared/ui/icon.component';
import type { IconName } from '../shared/ui/icon.component';
import { PageHeaderComponent } from '../shared/ui/page-header.component';
import { SpinnerComponent } from '../shared/ui/spinner.component';
import { SpaceTransactionListComponent } from './space-transaction-list.component';
import { spaceMoney } from './space-display';

/** Préférence « soldes masqués », gardée sur l'appareil (ce n'est pas une donnée sensible). */
const HIDE_KEY = 'kp_space_hide_balances';

/** Couleur de la carte de solde : suit la devise, jamais sa position dans la liste. */
const WALLET_TONES: Record<string, string> = { CDF: 'blue', USD: 'teal', EUR: 'violet' };

/** Noms usuels des devises courantes (sinon le code ISO). */
const CURRENCY_NAMES: Record<string, string> = {
  CDF: 'Franc congolais',
  USD: 'Dollar américain',
  EUR: 'Euro',
};

/** Actions rapides du client : sans chemin = prévue (grisée, « Bientôt »). */
const QUICK_ACTIONS: { label: string; icon: IconName; path?: string }[] = [
  { label: 'Ajouter', icon: 'plus', path: '/ajouter' },
  { label: 'Envoyer', icon: 'send', path: '/envoyer' },
  { label: 'Recevoir', icon: 'qr', path: '/recevoir' },
  { label: 'Mobile money', icon: 'phone', path: '/mobile-money' },
  { label: 'Crypto money', icon: 'bitcoin', path: '/crypto' },
  { label: 'Changer', icon: 'swap' },
];

interface MonthRow {
  currency: string;
  received: string;
  sent: string;
  symbol?: string;
  /** Longueur des barres, en % du plus grand des deux montants de la devise. */
  receivedPct: number;
  sentPct: number;
}

function readHidden(): boolean {
  try {
    return globalThis.localStorage?.getItem(HIDE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Tableau de bord de l'espace (D43, refondu D44) : une carte de solde par devise (couleur propre à
 * la devise, soldes masquables), actions rapides du client, dernières opérations, aperçu du mois
 * (reçu / envoyé par devise) et niveau de vérification. La salutation est dans l'en-tête.
 */
@Component({
  selector: 'kp-space-home-page',
  imports: [
    RouterLink,
    SpinnerComponent,
    SpaceTransactionListComponent,
    CurrencyLogoComponent,
    IconComponent,
    PageHeaderComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header icon="home" title="Accueil" [subtitle]="subtitle()">
      <button
        type="button"
        class="btn btn--secondary sh__mask"
        [attr.aria-pressed]="hidden()"
        (click)="toggleHidden()"
      >
        <kp-icon [name]="hidden() ? 'eye' : 'eye-off'" [size]="18" />
        {{ hidden() ? 'Afficher les soldes' : 'Masquer les soldes' }}
      </button>
    </kp-page-header>

    <div class="page-body">
      <div [class.page-split]="isClient()">
        <section class="sh__wallets" aria-label="Mes soldes">
          @if (data(); as d) {
            @for (w of d.wallets; track w.currency) {
              <article
                class="sh__wallet tone--{{ tone(w.currency) }}"
                [class.sh__wallet--off]="!w.currencyActive"
              >
                <div class="sh__wallet-head">
                  <span class="sh__wallet-logo"
                    ><kp-currency-logo [symbol]="w.symbol" [size]="26"
                  /></span>
                  <span class="sh__wallet-name">
                    <strong>{{ w.currency }}</strong>
                    <span>{{ currencyName(w.currency) }}</span>
                  </span>
                  @if (!w.currencyActive) {
                    <span class="sh__off">Suspendue</span>
                  }
                </div>
                <strong class="sh__balance">{{ show(w.balance, w.currency, w.symbol) }}</strong>
                <span class="sh__label">{{
                  isAgent() ? 'Fonds de roulement' : 'Solde disponible'
                }}</span>
                <span class="sh__wave" aria-hidden="true"></span>
              </article>
            }
          } @else if (error()) {
            <div class="card sh__error">
              <p>{{ error() }}</p>
              <button type="button" class="btn btn--secondary" (click)="load()">Réessayer</button>
            </div>
          } @else {
            <div class="card sh__loading"><kp-spinner /></div>
          }
        </section>

        @if (isClient()) {
          <section class="card sh__quick-card" aria-labelledby="sh-quick">
            <h2 class="card__title" id="sh-quick">Actions rapides</h2>
            <ul class="sh__quick">
              @for (a of quick; track a.label) {
                <li>
                  @if (a.path) {
                    <a class="sh__action" [routerLink]="home() + a.path">
                      <span class="sh__action-icon" aria-hidden="true"
                        ><kp-icon [name]="a.icon" [size]="20"
                      /></span>
                      {{ a.label }}
                    </a>
                  } @else {
                    <span class="sh__action is-soon" aria-disabled="true">
                      <span class="sh__action-icon" aria-hidden="true"
                        ><kp-icon [name]="a.icon" [size]="20"
                      /></span>
                      {{ a.label }}
                      <span class="sh__soon">Bientôt</span>
                    </span>
                  }
                </li>
              }
            </ul>
          </section>
        }
      </div>

      @if (data(); as d) {
        <div class="page-split">
          <section class="card">
            <div class="card__head">
              <h2 class="card__title">Dernières opérations</h2>
              <a [routerLink]="home() + '/historique'">Tout l’historique</a>
            </div>
            <kp-space-transaction-list [items]="d.recent" [viewer]="viewer()" [masked]="hidden()" />
          </section>

          <aside class="page-split__side" aria-label="Aperçu">
            <section class="card" aria-labelledby="sh-month">
              <h2 class="card__title sh__side-title" id="sh-month">Ce mois-ci</h2>
              @for (m of month(); track m.currency) {
                <div class="sh__mrow">
                  <span class="sh__mcur">{{ m.currency }}</span>
                  <div class="sh__mline">
                    <span class="sh__mlabel"
                      ><kp-icon name="arrow-down" [size]="14" [stroke]="2.4" />Reçu</span
                    >
                    <span class="sh__bar"
                      ><span
                        class="sh__bar-fill sh__bar-fill--in"
                        [style.width.%]="m.receivedPct"
                      ></span
                    ></span>
                    <span class="sh__mval sh__in"
                      >+ {{ show(m.received, m.currency, m.symbol) }}</span
                    >
                  </div>
                  <div class="sh__mline">
                    <span class="sh__mlabel"
                      ><kp-icon name="arrow-up" [size]="14" [stroke]="2.4" />Envoyé</span
                    >
                    <span class="sh__bar"
                      ><span
                        class="sh__bar-fill sh__bar-fill--out"
                        [style.width.%]="m.sentPct"
                      ></span
                    ></span>
                    <span class="sh__mval">− {{ show(m.sent, m.currency, m.symbol) }}</span>
                  </div>
                </div>
              } @empty {
                <p class="sh__muted">Aucun mouvement depuis le début du mois.</p>
              }
            </section>

            @if (me(); as m) {
              <section class="card sh__kyc">
                <span class="sh__kyc-icon" aria-hidden="true"
                  ><kp-icon name="shield-check" [size]="22"
                /></span>
                <div class="sh__kyc-text">
                  <strong>Vérification : niveau {{ m.kycLevel }}</strong>
                  <span>Vos plafonds d’opérations dépendent de ce niveau.</span>
                </div>
                <a
                  class="sh__kyc-link"
                  [routerLink]="home() + '/profil'"
                  aria-label="Voir mon profil"
                  ><kp-icon name="chevron-right" [size]="18"
                /></a>
              </section>
            }
          </aside>
        </div>
      }
    </div>
  `,
  styles: `
    .sh__mask {
      white-space: nowrap;
    }
    .sh__wallets {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 16px;
    }
    .sh__wallet {
      container-type: inline-size;
      position: relative;
      overflow: hidden;
      isolation: isolate;
      min-height: 158px;
      padding: 18px 20px 22px;
      border-radius: 18px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      color: #ffffff;
      box-shadow: 0 8px 22px rgba(11, 31, 68, 0.16);
    }
    .tone--blue {
      background: linear-gradient(135deg, #2f6df0 0%, #1a4fc4 50%, #102f86 100%);
    }
    .tone--teal {
      background: linear-gradient(135deg, #0f8f9c 0%, #0a6f80 50%, #084f63 100%);
    }
    .tone--violet {
      background: linear-gradient(135deg, #5b3fd6 0%, #3f2bb0 50%, #2a1d84 100%);
    }
    .tone--navy {
      background: linear-gradient(135deg, #2a3f6b 0%, #1b2c52 50%, #0f1b38 100%);
    }
    .sh__wallet--off {
      filter: grayscale(0.85);
      opacity: 0.8;
    }
    .sh__wallet-head {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 6px;
    }
    .sh__wallet-logo {
      display: inline-flex;
      padding: 3px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.95);
    }
    .sh__wallet-name {
      display: flex;
      flex-direction: column;
      line-height: 1.25;
      min-width: 0;
    }
    .sh__wallet-name strong {
      font-size: 15px;
    }
    .sh__wallet-name span {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.8);
    }
    .sh__off {
      margin-left: auto;
      padding: 2px 9px;
      border-radius: var(--radius-pill);
      background: rgba(255, 255, 255, 0.2);
      font-size: 11.5px;
      font-weight: 600;
    }
    .sh__balance {
      font-size: clamp(20px, 11cqi, 30px);
      font-weight: 700;
      line-height: 1.15;
      letter-spacing: -0.01em;
      overflow-wrap: anywhere;
    }
    .sh__label {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.85);
    }
    .sh__wave {
      position: absolute;
      z-index: -1;
      left: 0;
      right: 0;
      bottom: 0;
      height: 56px;
      background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 56' preserveAspectRatio='none'%3E%3Cpath d='M0 34 C 70 14 130 50 200 32 S 330 12 400 30 V56 H0Z' fill='%23ffffff' fill-opacity='0.07'/%3E%3Cpath d='M0 44 C 80 28 150 58 230 42 S 350 30 400 40' fill='none' stroke='%23ffffff' stroke-opacity='0.16' stroke-width='1.5'/%3E%3C/svg%3E")
        no-repeat bottom / 100% 100%;
    }
    .sh__wallet::after {
      content: '';
      position: absolute;
      z-index: -1;
      right: -40px;
      top: -40px;
      width: 150px;
      height: 150px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.07);
    }
    .sh__quick-card .card__title {
      margin-bottom: 14px;
    }
    .sh__quick {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .sh__quick li {
      display: flex;
    }
    .sh__action {
      position: relative;
      flex: 1;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 16px 6px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 14px;
      color: var(--text);
      text-decoration: none;
      font-size: 13.5px;
      font-weight: 600;
      transition:
        border-color 0.15s,
        transform 0.15s;
    }
    .sh__action:hover:not(.is-soon) {
      border-color: var(--primary);
      transform: translateY(-1px);
    }
    // Fonctionnalité prévue : grisée, non cliquable
    .sh__action.is-soon {
      cursor: default;
      color: var(--text-muted);
      background: var(--surface);
      border-style: dashed;
    }
    .sh__action.is-soon .sh__action-icon {
      background: var(--border);
      color: var(--text-muted);
      box-shadow: none;
    }
    .sh__soon {
      margin-top: -4px;
      padding: 1px 7px;
      border-radius: var(--radius-pill);
      background: var(--bg);
      border: 1px solid var(--border);
      font-size: 10px;
      font-weight: 700;
      color: var(--text-muted);
    }
    .sh__action-icon {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      background: linear-gradient(135deg, #3b7bf0 0%, var(--primary) 60%);
      box-shadow: 0 6px 14px rgba(29, 91, 214, 0.25);
    }
    .sh__side-title {
      margin-bottom: 14px;
    }
    .sh__mrow {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 0;
      border-top: 1px solid var(--border);
    }
    .sh__mrow:first-of-type {
      border-top: 0;
      padding-top: 0;
    }
    .sh__mcur {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text-body);
    }
    .sh__mline {
      display: grid;
      grid-template-columns: 74px minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      font-size: 13px;
    }
    .sh__mlabel {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--text-muted);
    }
    .sh__bar {
      height: 8px;
      border-radius: 4px;
      background: var(--bg);
      overflow: hidden;
    }
    .sh__bar-fill {
      display: block;
      height: 100%;
      min-width: 2px;
      border-radius: 4px;
    }
    .sh__bar-fill--in {
      background: #1f9d61;
    }
    .sh__bar-fill--out {
      background: #3b6fd8;
    }
    .sh__mval {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      color: var(--text);
    }
    .sh__in {
      color: var(--success-text);
    }
    .sh__muted {
      font-size: 13.5px;
      color: var(--text-muted);
    }
    .sh__kyc {
      flex-direction: row;
      align-items: center;
      gap: 14px;
    }
    .sh__kyc-icon {
      flex: none;
      width: 44px;
      height: 44px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--success-text);
      background: var(--success-bg);
    }
    .sh__kyc-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      font-size: 13px;
      color: var(--text-muted);
    }
    .sh__kyc-text strong {
      font-size: 14px;
      color: var(--text);
    }
    .sh__kyc-link {
      margin-left: auto;
      flex: none;
      display: inline-flex;
      padding: 6px;
      border-radius: 10px;
      color: var(--text-body);
    }
    .sh__kyc-link:hover {
      background: var(--bg);
      color: var(--primary);
    }
    .sh__loading,
    .sh__error {
      grid-column: 1 / -1;
    }
    .sh__loading {
      display: flex;
      justify-content: center;
      padding: 48px;
    }
    .sh__error {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      color: var(--danger-text);
    }
    @media (max-width: 640px) {
      .sh__wallets {
        grid-template-columns: minmax(0, 1fr);
        gap: 12px;
      }
      .sh__wallet {
        min-height: 0;
        padding: 14px 16px 18px;
      }
      .sh__balance {
        font-size: 26px;
      }
      .sh__mask {
        padding-left: 12px;
        padding-right: 12px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .sh__action {
        transition: none;
      }
    }
  `,
})
export class SpaceHomePage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly store = inject(SpaceStore);

  readonly data = signal<SpaceWalletsDto | null>(null);
  readonly error = signal<string | null>(null);
  readonly hidden = signal(readHidden());
  readonly quick = QUICK_ACTIONS;
  readonly me = this.store.me;
  readonly home = this.store.home;
  readonly viewer = computed(() => this.store.me()?.type ?? 'CLIENT');
  readonly isAgent = computed(() => this.viewer() === 'AGENT');
  readonly isClient = computed(() => this.viewer() === 'CLIENT');
  readonly subtitle = computed(() =>
    this.isClient()
      ? 'Vos soldes, vos raccourcis et vos dernières opérations.'
      : 'Vos soldes et vos dernières opérations.',
  );

  /** Aperçu du mois : une ligne par devise ayant bougé, barres à l'échelle de cette devise. */
  readonly month = computed<MonthRow[]>(() => {
    const d = this.data();
    if (!d) return [];
    return d.month.map((m: SpaceMonthTotalsDto) => {
      const received = Number(m.received);
      const sent = Number(m.sent);
      const max = Math.max(received, sent) || 1;
      return {
        ...m,
        symbol: d.wallets.find((w: WalletDto) => w.currency === m.currency)?.symbol,
        receivedPct: Math.round((received / max) * 100),
        sentPct: Math.round((sent / max) * 100),
      };
    });
  });

  ngOnInit(): void {
    void this.load();
  }

  tone(currency: string): string {
    return WALLET_TONES[currency] ?? 'navy';
  }

  currencyName(currency: string): string {
    return CURRENCY_NAMES[currency] ?? 'Portefeuille';
  }

  /** Montant affiché, ou masqué (« •••• FC ») si le titulaire a caché ses soldes. */
  show(value: string, currency: string, symbol?: string): string {
    if (!this.hidden()) return spaceMoney(value, currency, symbol);
    return `•••• ${symbol ?? currency}`;
  }

  toggleHidden(): void {
    const next = !this.hidden();
    this.hidden.set(next);
    try {
      globalThis.localStorage?.setItem(HIDE_KEY, next ? '1' : '0');
    } catch {
      // Stockage indisponible (navigation privée) : la préférence vaut pour cette page seulement
    }
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      this.data.set(await this.api.wallets());
    } catch (err) {
      this.error.set(toApiError(err).message);
    }
  }
}
