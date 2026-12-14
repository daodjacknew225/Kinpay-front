import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CryptoChartRange, CryptoOfferDto, CryptoPriceDto } from '../../domain';
import { SpaceApiService } from '../../core/space/space-api.service';
import { IconComponent } from '../../shared/ui/icon.component';
import type { IconName } from '../../shared/ui/icon.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { CryptoChartComponent, usdPrice } from './crypto-chart.ui';
import type { ChartPoint } from './crypto-chart.ui';
import { CryptoCoinComponent, cryptoShortName, cryptoSlug } from './crypto-coin.ui';

export interface CryptoActionsData {
  offer: CryptoOfferDto;
  /** Accueil de l'espace (ex. /client). */
  home: string;
  /** Prix indicatif déjà chargé par la rubrique (null si indisponible). */
  price: CryptoPriceDto | null;
}

/** Sens d'une opération : la paire doit y être ouverte (console, D50). */
export type CryptoDirection = 'deposit' | 'withdrawal';

/**
 * Actions d'une crypto, dans l'ordre de l'application du partenaire. Sans chemin, ou paire fermée
 * dans ce sens : grisée, « Bientôt ».
 */
export const CRYPTO_ACTIONS: readonly {
  label: string;
  icon: IconName;
  path?: string;
  direction?: CryptoDirection;
  hint: string;
}[] = [
  { label: 'Acheter', icon: 'plus', hint: 'Acheter de la crypto avec vos dollars' },
  { label: 'Vendre', icon: 'currency', hint: 'Vendre de la crypto contre des dollars' },
  {
    label: 'Recevoir',
    icon: 'arrow-down',
    path: '/ajouter',
    direction: 'deposit',
    hint: 'Payez en crypto : votre portefeuille en dollars ou en francs est crédité',
  },
  {
    label: 'Envoyer',
    icon: 'arrow-up',
    path: '/envoyer',
    direction: 'withdrawal',
    hint: 'Envoyez des dollars de votre portefeuille en crypto vers une adresse',
  },
  { label: 'Swapper', icon: 'swap', hint: 'Échanger une crypto contre une autre' },
];

/** Opérations disponibles (page d'une paire, lien direct). */
export const CRYPTO_OPERATIONS = CRYPTO_ACTIONS.filter((a) => a.path).map((a) => ({
  path: a.path!,
  direction: a.direction!,
  icon: a.icon,
  title: a.label,
  text: (asset: string) => a.hint.replace('en crypto', `en ${asset}`) + '.',
}));

const RANGES: readonly { key: CryptoChartRange; label: string; name: string }[] = [
  { key: '1D', label: '1J', name: '1 jour' },
  { key: '1W', label: '1S', name: '1 semaine' },
  { key: '1M', label: '1M', name: '1 mois' },
  { key: '1Y', label: '1A', name: '1 an' },
];

/**
 * Panneau latéral droit de la rubrique Crypto money : la paire choisie, son prix indicatif et sa
 * courbe (1J, 1S, 1M, 1A ; CoinGecko), puis les actions comme dans l'application du partenaire :
 * Recevoir et Envoyer ouvrent le formulaire ; Acheter, Vendre et Swapper sont « Bientôt » (la
 * Business API Fondeka ne les propose pas, et le client n'a pas de solde en crypto).
 */
@Component({
  selector: 'kp-crypto-actions-drawer',
  imports: [RouterLink, IconComponent, SpinnerComponent, CryptoCoinComponent, CryptoChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="dr__head">
      <kp-crypto-coin [asset]="o.asset" [logo]="o.logoUrl" [size]="52" />
      <div class="dr__titles">
        <h2 class="dr__title" id="crypto-actions-title">{{ name }} · {{ o.asset }}</h2>
        <span class="dr__network">Réseau {{ o.networkName }}</span>
      </div>
      <button type="button" class="dr__close" aria-label="Fermer le panneau" (click)="close()">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </header>

    <div class="dr__body">
      <section class="dr__market" aria-label="Prix du marché">
        <div class="dr__price-row">
          <div>
            <span class="dr__label">{{ hovered() ? when(hovered()!.t) : 'Prix' }}</span>
            <strong class="dr__price tabular" data-price>{{ shownPrice() }}</strong>
          </div>
          @if (!hovered() && change(); as c) {
            <span class="dr__change" [class.is-down]="c.down" data-change
              >{{ c.down ? '▼' : '▲' }} {{ c.text }} <small>24 h</small></span
            >
          }
        </div>
        @if (chartLoading()) {
          <p class="dr__chart-state"><kp-spinner /> Chargement de la courbe…</p>
        } @else if (points().length > 1) {
          <kp-crypto-chart [points]="points()" [asset]="o.asset" (hovered)="hovered.set($event)" />
        } @else {
          <p class="dr__chart-state" data-chart-off>Courbe indisponible pour le moment.</p>
        }
        <div class="dr__ranges" role="group" aria-label="Période de la courbe">
          @for (r of ranges; track r.key) {
            <button
              type="button"
              class="dr__range"
              [class.is-active]="range() === r.key"
              [attr.aria-pressed]="range() === r.key"
              [attr.aria-label]="r.name"
              (click)="setRange(r.key)"
            >
              {{ r.label }}
            </button>
          }
        </div>
        <p class="dr__source">Prix indicatifs du marché (CoinGecko).</p>
      </section>

      <ul class="dr__actions" role="list">
        @for (a of actions; track a.label) {
          <li>
            @if (a.path && (!a.direction || o[a.direction])) {
              <a
                class="dr__action"
                [routerLink]="base + a.path"
                [attr.data-option]="a.path"
                [attr.title]="a.hint"
                (click)="close()"
              >
                <span class="dr__action-icon" aria-hidden="true"
                  ><kp-icon [name]="a.icon" [size]="22"
                /></span>
                <span class="dr__action-label">{{ a.label }}</span>
              </a>
            } @else {
              <span class="dr__action is-soon" aria-disabled="true" [attr.data-soon]="a.label">
                <span class="dr__action-icon" aria-hidden="true"
                  ><kp-icon [name]="a.icon" [size]="22"
                /></span>
                <span class="dr__action-label">{{ a.label }}</span>
                <span class="dr__soon">Bientôt</span>
              </span>
            }
          </li>
        }
      </ul>

      <p class="dr__warn" role="note">
        <kp-icon name="alert" [size]="18" />
        <span
          >Uniquement du <strong>{{ o.asset }}</strong> sur le réseau
          <strong>{{ o.networkName }}</strong> : une autre crypto ou un autre réseau serait
          perdu.</span
        >
      </p>
      <p class="dr__note">
        Recevoir : montant en crypto, en dollars ou en francs. Envoyer : en dollars, depuis votre
        portefeuille USD. Adresse {{ o.networkName }} : {{ o.addressHint }}.
      </p>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .dr__head {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 20px 20px 18px;
      border-bottom: 1px solid var(--border);
    }
    .dr__titles {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .dr__title {
      margin: 0;
      font-size: 18px;
    }
    .dr__network {
      color: var(--text-muted);
      font-size: 13.5px;
    }
    .dr__close {
      flex: none;
      width: 40px;
      height: 40px;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
    }
    .dr__close:hover {
      background: var(--bg);
      color: var(--text);
    }
    .dr__close:focus-visible,
    .dr__op:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .dr__body {
      flex: 1;
      overflow-y: auto;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .dr__market {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 16px;
      border: 1px solid var(--border);
      border-radius: 16px;
      background: var(--bg);
    }
    .dr__price-row {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 12px;
    }
    .dr__label {
      display: block;
      color: var(--text-muted);
      font-size: 13px;
    }
    .dr__price {
      font-size: 24px;
      font-weight: 800;
    }
    .dr__change {
      flex: none;
      font-size: 13px;
      font-weight: 700;
      color: #1a7f4b;
    }
    .dr__change.is-down {
      color: #c0392b;
    }
    .dr__change small {
      font-weight: 400;
      color: var(--text-muted);
    }
    .dr__chart-state {
      height: 150px;
      margin: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      color: var(--text-muted);
      font-size: 13.5px;
    }
    .dr__ranges {
      display: flex;
      justify-content: center;
      gap: 6px;
    }
    .dr__range {
      min-width: 44px;
      min-height: 36px;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .dr__range.is-active {
      background: var(--primary);
      color: #fff;
    }
    .dr__range:focus-visible,
    .dr__action:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .dr__source {
      margin: 0;
      color: var(--text-muted);
      font-size: 12px;
      text-align: center;
    }
    .dr__actions {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 4px;
    }
    .dr__action {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 6px 0;
      border-radius: 12px;
      color: var(--text);
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
      text-align: center;
    }
    .dr__action-icon {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      color: #fff;
      background: linear-gradient(135deg, #2c6ae6 0%, var(--primary) 100%);
      transition: transform 0.15s;
    }
    a.dr__action:hover .dr__action-icon {
      transform: translateY(-2px);
    }
    .dr__action.is-soon {
      color: var(--text-muted);
      cursor: default;
    }
    .dr__action.is-soon .dr__action-icon {
      color: var(--text-muted);
      background: var(--bg);
      border: 1px dashed var(--border);
    }
    .dr__soon {
      margin-top: -4px;
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .dr__warn {
      display: flex;
      gap: 8px;
      margin: 0;
      padding: 12px;
      border-radius: 12px;
      background: var(--warning-bg);
      font-size: 13px;
    }
    .dr__warn kp-icon {
      flex: none;
      color: #a36a00;
    }
    .dr__note {
      margin: 0;
      color: var(--text-muted);
      font-size: 13px;
    }
  `,
})
export class CryptoActionsDrawer implements OnInit {
  private readonly ref = inject(DialogRef);
  private readonly api = inject(SpaceApiService);
  private readonly data = inject<CryptoActionsData>(DIALOG_DATA);
  readonly o = this.data.offer;
  readonly name = cryptoShortName(this.o.assetName);
  readonly base = `${this.data.home}/crypto/${cryptoSlug(this.o)}`;
  readonly actions = CRYPTO_ACTIONS;
  readonly ranges = RANGES;

  readonly range = signal<CryptoChartRange>('1D');
  readonly points = signal<ChartPoint[]>([]);
  readonly chartLoading = signal(true);
  readonly hovered = signal<ChartPoint | null>(null);
  private readonly charts = new Map<CryptoChartRange, ChartPoint[]>();

  readonly shownPrice = computed(() => {
    const h = this.hovered();
    if (h) return usdPrice(h.price);
    const p = this.data.price?.price ?? this.points().at(-1)?.price;
    return p === undefined ? '—' : usdPrice(p);
  });

  readonly change = computed(() => {
    const c = this.data.price?.change24h;
    if (c === null || c === undefined) return null;
    const n = Number(c);
    const text = `${new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Math.abs(n))} %`;
    return { down: n < 0, text };
  });

  ngOnInit(): void {
    void this.loadChart();
  }

  setRange(range: CryptoChartRange): void {
    if (range === this.range()) return;
    this.range.set(range);
    void this.loadChart();
  }

  private async loadChart(): Promise<void> {
    const range = this.range();
    this.hovered.set(null);
    const cached = this.charts.get(range);
    if (cached) {
      this.points.set(cached);
      this.chartLoading.set(false);
      return;
    }
    this.chartLoading.set(true);
    try {
      const chart = await this.api.cryptoChart(this.o.asset, range);
      this.charts.set(range, chart.points);
      if (this.range() === range) this.points.set(chart.points);
    } catch {
      if (this.range() === range) this.points.set([]);
    } finally {
      if (this.range() === range) this.chartLoading.set(false);
    }
  }

  /** Date du point survolé : heure sur 1 jour, jour et heure sur 1 semaine, date au-delà. */
  when(t: number): string {
    const range = this.range();
    const opts: Intl.DateTimeFormatOptions =
      range === '1D'
        ? { hour: '2-digit', minute: '2-digit' }
        : range === '1W'
          ? { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
          : { day: 'numeric', month: 'short', year: 'numeric' };
    return new Intl.DateTimeFormat('fr-FR', opts).format(new Date(t));
  }

  close(): void {
    this.ref.close();
  }
}
