import { Dialog } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { CryptoOfferDto, CryptoPriceDto } from '../../domain';
import { SpaceApiService } from '../../core/space/space-api.service';
import { SpaceStore } from '../../core/space/space.store';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { CRYPTO_OPERATIONS, CryptoActionsDrawer } from './crypto-actions.drawer';
import type { CryptoActionsData } from './crypto-actions.drawer';
import { usdPrice } from './crypto-chart.ui';
import { CryptoCoinComponent, cryptoShortName, matchesCryptoParam } from './crypto-coin.ui';

/**
 * Rubrique Crypto money de l'espace client (D50) : d'abord les cryptos proposées (une carte par
 * paire crypto / réseau ouverte dans la console) ; un clic ouvre à droite le panneau des opérations
 * (« Ajouter de l'argent », « Envoyer »). /crypto/usdt-trc20 affiche ces opérations en page (lien direct).
 */
@Component({
  selector: 'kp-space-crypto-hub-page',
  imports: [RouterLink, IconComponent, PageHeaderComponent, SpinnerComponent, CryptoCoinComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let sel = selected();
    @let a = sel[0];
    <kp-page-header
      icon="bitcoin"
      [title]="a ? a.assetName : 'Crypto money'"
      [subtitle]="a ? 'Choisissez l’opération.' : 'Choisissez une cryptomonnaie, puis l’opération.'"
    />
    <div class="page-body">
      @if (loading()) {
        <p class="loading loading--block"><kp-spinner [size]="24" /> Chargement des cryptos…</p>
      } @else if (offers().length === 0) {
        <section class="card cx__state" data-off>
          <span class="cx__badge" aria-hidden="true"><kp-icon name="alert" [size]="26" /></span>
          <h2>Crypto money indisponible</h2>
          <p>La crypto money n’est pas encore ouverte. Réessayez plus tard.</p>
          <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
        </section>
      } @else if (!param) {
        <ul class="cx__grid" role="list">
          @for (o of offers(); track o.code) {
            <li>
              <button
                type="button"
                class="cx__card"
                aria-haspopup="dialog"
                [attr.data-offer]="o.code"
                (click)="openActions(o)"
              >
                <kp-crypto-coin [asset]="o.asset" [logo]="o.logoUrl" [size]="52" />
                <span class="cx__text">
                  <strong>{{ name(o) }}</strong>
                  <span class="cx__code">{{ o.asset }}</span>
                  <span class="cx__networks">
                    <span>{{ o.networkName }}</span>
                  </span>
                </span>
                @if (priceOf(o.asset); as p) {
                  <span class="cx__price" data-price>
                    <strong class="tabular">{{ usd(p.price) }}</strong>
                    @if (p.change24h !== null) {
                      <small [class.is-down]="+p.change24h < 0"
                        >{{ +p.change24h < 0 ? '▼' : '▲' }} {{ pct(p.change24h) }}</small
                      >
                    }
                  </span>
                }
                <kp-icon name="chevron-right" [size]="20" />
              </button>
            </li>
          }
        </ul>
        <p class="cx__note">
          <kp-icon name="alert" [size]="16" />
          <span
            >Recevoir : montant en crypto, en dollars ou en francs ; envoyer : en dollars. La crypto
            est convertie au moment de l’opération. Utilisez toujours le réseau indiqué.</span
          >
        </p>
      } @else if (a) {
        <a class="cx__back" [routerLink]="home() + '/crypto'">
          <kp-icon name="chevron-right" [size]="16" class="cx__back-icon" /> Toutes les cryptos
        </a>
        <section class="card cx__hero">
          <kp-crypto-coin [asset]="a.asset" [logo]="a.logoUrl" [size]="56" />
          <div>
            <strong class="cx__hero-name">{{ name(a) }} · {{ a.asset }}</strong>
            <span class="cx__networks">
              @for (n of sel; track n.code) {
                <span>{{ n.networkName }}</span>
              }
            </span>
          </div>
        </section>
        <ul class="cx__ops" role="list">
          @for (op of openOperations(); track op.path) {
            <li>
              <a
                class="cx__op"
                [routerLink]="home() + '/crypto/' + param + op.path"
                [attr.data-option]="op.path"
              >
                <span class="cx__op-icon" aria-hidden="true"
                  ><kp-icon [name]="op.icon" [size]="24"
                /></span>
                <span class="cx__text">
                  <strong>{{ op.title }}</strong>
                  <span>{{ op.text(a.asset) }}</span>
                </span>
                <kp-icon name="chevron-right" [size]="20" />
              </a>
            </li>
          }
        </ul>
      } @else {
        <section class="card cx__state" data-unknown>
          <span class="cx__badge" aria-hidden="true"><kp-icon name="alert" [size]="26" /></span>
          <h2>Crypto non proposée</h2>
          <p>Cette cryptomonnaie n’est pas proposée pour l’instant.</p>
          <a class="btn btn--secondary" [routerLink]="home() + '/crypto'">Voir les cryptos</a>
        </section>
      }
    </div>
  `,
  styles: `
    .cx__grid,
    .cx__ops {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 16px;
    }
    .cx__ops {
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    }
    .cx__grid li,
    .cx__ops li {
      display: flex;
    }
    .cx__card {
      width: 100%;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .cx__card,
    .cx__op {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 20px;
      color: var(--text);
      text-decoration: none;
      background: var(--surface);
      border: 1.5px solid var(--border);
      border-radius: 16px;
      transition:
        border-color 0.15s,
        box-shadow 0.15s,
        transform 0.15s;
    }
    .cx__card:hover,
    .cx__op:hover {
      border-color: var(--primary);
      box-shadow: 0 8px 24px rgba(11, 31, 68, 0.08);
    }
    .cx__card:focus-visible,
    .cx__op:focus-visible,
    .cx__back:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .cx__card > kp-icon,
    .cx__op > kp-icon {
      display: inline-flex;
      color: var(--text-muted);
    }
    .cx__text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 3px;
      line-height: 1.4;
    }
    .cx__text strong {
      font-size: 16px;
    }
    .cx__text > span:not(.cx__networks) {
      font-size: 13.5px;
      color: var(--text-muted);
    }
    .cx__price {
      flex: none;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 2px;
      font-size: 14px;
    }
    .cx__price small {
      font-size: 12px;
      font-weight: 700;
      color: #1a7f4b;
    }
    .cx__price small.is-down {
      color: #c0392b;
    }
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .cx__code {
      font-weight: 700;
      letter-spacing: 0.02em;
    }
    .cx__networks {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 6px;
    }
    .cx__networks span {
      padding: 2px 9px;
      border-radius: var(--radius-pill);
      background: var(--bg);
      border: 1px solid var(--border);
      font-size: 12px;
      color: var(--text-muted);
    }
    .cx__note {
      display: flex;
      gap: 8px;
      margin: 16px 0 0;
      color: var(--text-muted);
      font-size: 13px;
    }
    .cx__note kp-icon {
      flex: none;
      margin-top: 1px;
    }
    .cx__back {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 44px;
      margin-bottom: 8px;
      color: var(--primary);
      font-weight: 600;
      text-decoration: none;
    }
    .cx__back-icon {
      display: inline-flex;
      transform: rotate(180deg);
    }
    .cx__hero {
      display: flex;
      align-items: center;
      gap: 16px;
      margin-bottom: 16px;
    }
    .cx__hero-name {
      font-size: 18px;
    }
    .cx__op-icon {
      flex: none;
      width: 52px;
      height: 52px;
      border-radius: 14px;
      display: grid;
      place-items: center;
      color: #fff;
      background: linear-gradient(135deg, #2c6ae6 0%, var(--primary) 100%);
    }
    .cx__state {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      text-align: center;
    }
    .cx__state h2,
    .cx__state p {
      margin: 0;
    }
    .cx__badge {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      color: #fff;
      background: #d93a3a;
    }
  `,
})
export class SpaceCryptoHubPage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(Dialog);
  private readonly overlay = inject(Overlay);
  readonly home = inject(SpaceStore).home;

  /** Paire choisie (/crypto/usdt-trc20) ou crypto (/crypto/usdt) ; null sur la liste. */
  readonly param = (this.route.snapshot.paramMap?.get('asset') ?? '').toLowerCase() || null;

  readonly loading = signal(true);
  readonly offers = signal<CryptoOfferDto[]>([]);
  /** Prix indicatifs par crypto (vide si CoinGecko ne répond pas : les cartes restent utilisables). */
  readonly prices = signal<CryptoPriceDto[]>([]);

  priceOf(asset: string): CryptoPriceDto | null {
    return this.prices().find((p) => p.asset === asset) ?? null;
  }

  usd(value: string): string {
    return usdPrice(value);
  }

  pct(value: string): string {
    return `${new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Math.abs(Number(value)))} %`;
  }
  readonly selected = computed(() =>
    this.param ? this.offers().filter((o) => matchesCryptoParam(o, this.param)) : [],
  );

  /** Opérations de la paire dans le panneau latéral droit. */
  openActions(offer: CryptoOfferDto): void {
    this.dialog.open<void, CryptoActionsData>(CryptoActionsDrawer, {
      data: { offer, home: this.home(), price: this.priceOf(offer.asset) },
      panelClass: 'kp-drawer-panel',
      ariaLabelledBy: 'crypto-actions-title',
      positionStrategy: this.overlay.position().global().right('0').top('0'),
      height: '100%',
    });
  }

  name(o: CryptoOfferDto): string {
    return cryptoShortName(o.assetName);
  }

  /** Opérations ouvertes pour au moins un réseau de la crypto choisie. */
  readonly openOperations = computed(() =>
    CRYPTO_OPERATIONS.filter((op) => this.selected().some((o) => o[op.direction])),
  );

  ngOnInit(): void {
    void this.api
      .cryptoAvailability()
      .then((a) => {
        this.offers.set(a.enabled ? a.offers : []);
        if (a.enabled && a.offers.length && !this.param) void this.loadPrices();
      })
      .catch(() => this.offers.set([]))
      .finally(() => this.loading.set(false));
  }

  private async loadPrices(): Promise<void> {
    try {
      this.prices.set((await this.api.cryptoPrices()).prices);
    } catch {
      this.prices.set([]);
    }
  }
}
