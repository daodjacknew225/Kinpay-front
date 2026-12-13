import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { CryptoOfferDto } from '../../domain';
import { SpaceApiService } from '../../core/space/space-api.service';
import { SpaceStore } from '../../core/space/space.store';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { CryptoCoinComponent, cryptoShortName } from './crypto-coin.ui';

/** Une cryptomonnaie proposée et ses réseaux. */
export interface CryptoAsset {
  asset: string;
  assetName: string;
  name: string;
  networks: CryptoOfferDto[];
}

/** Regroupe les paires crypto / réseau par crypto, dans l'ordre reçu. */
export function groupCryptoAssets(offers: readonly CryptoOfferDto[]): CryptoAsset[] {
  const byAsset = new Map<string, CryptoAsset>();
  for (const o of offers) {
    const group = byAsset.get(o.asset) ?? {
      asset: o.asset,
      assetName: o.assetName,
      name: cryptoShortName(o.assetName),
      networks: [],
    };
    group.networks.push(o);
    byAsset.set(o.asset, group);
  }
  return [...byAsset.values()];
}

/**
 * Rubrique Crypto money de l'espace client (D50) : d'abord les cryptomonnaies proposées (une carte
 * par crypto, avec ses réseaux), puis, pour la crypto choisie (/crypto/:asset), l'opération :
 * « Ajouter de l'argent » ou « Envoyer ».
 */
@Component({
  selector: 'kp-space-crypto-hub-page',
  imports: [RouterLink, IconComponent, PageHeaderComponent, SpinnerComponent, CryptoCoinComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let a = selected();
    <kp-page-header
      icon="bitcoin"
      [title]="a ? a.assetName : 'Crypto money'"
      [subtitle]="
        a
          ? 'Choisissez l’opération. Les montants sont en dollars, sur votre portefeuille USD.'
          : 'Choisissez une cryptomonnaie, puis l’opération.'
      "
    />
    <div class="page-body">
      @if (loading()) {
        <p class="loading loading--block"><kp-spinner [size]="24" /> Chargement des cryptos…</p>
      } @else if (assets().length === 0) {
        <section class="card cx__state" data-off>
          <span class="cx__badge" aria-hidden="true"><kp-icon name="alert" [size]="26" /></span>
          <h2>Crypto money indisponible</h2>
          <p>La crypto money n’est pas encore ouverte. Réessayez plus tard.</p>
          <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
        </section>
      } @else if (!assetParam) {
        <ul class="cx__grid" role="list">
          @for (c of assets(); track c.asset) {
            <li>
              <a
                class="cx__card"
                [routerLink]="home() + '/crypto/' + c.asset.toLowerCase()"
                [attr.data-asset]="c.asset"
              >
                <kp-crypto-coin [asset]="c.asset" [size]="52" />
                <span class="cx__text">
                  <strong>{{ c.name }}</strong>
                  <span class="cx__code">{{ c.asset }}</span>
                  <span class="cx__networks">
                    @for (n of c.networks; track n.code) {
                      <span>{{ n.networkName }}</span>
                    }
                  </span>
                </span>
                <kp-icon name="chevron-right" [size]="20" />
              </a>
            </li>
          }
        </ul>
        <p class="cx__note">
          <kp-icon name="alert" [size]="16" />
          <span
            >Vos montants sont toujours en dollars : la crypto est convertie au moment de
            l’opération.</span
          >
        </p>
      } @else if (a) {
        <a class="cx__back" [routerLink]="home() + '/crypto'">
          <kp-icon name="chevron-right" [size]="16" class="cx__back-icon" /> Toutes les cryptos
        </a>
        <section class="card cx__hero">
          <kp-crypto-coin [asset]="a.asset" [size]="56" />
          <div>
            <strong class="cx__hero-name">{{ a.name }} · {{ a.asset }}</strong>
            <span class="cx__networks">
              @for (n of a.networks; track n.code) {
                <span>{{ n.networkName }}</span>
              }
            </span>
          </div>
        </section>
        <ul class="cx__ops" role="list">
          @for (op of operations; track op.path) {
            <li>
              <a
                class="cx__op"
                [routerLink]="home() + '/crypto/' + a.asset.toLowerCase() + op.path"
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
  readonly home = inject(SpaceStore).home;

  /** Crypto choisie (/crypto/:asset), en majuscules ; null sur la liste. */
  readonly assetParam = (this.route.snapshot.paramMap?.get('asset') ?? '').toUpperCase() || null;

  readonly loading = signal(true);
  readonly assets = signal<CryptoAsset[]>([]);
  readonly selected = computed(
    () => this.assets().find((a) => a.asset === this.assetParam) ?? null,
  );

  readonly operations = [
    {
      path: '/ajouter',
      icon: 'arrow-down' as const,
      title: 'Ajouter de l’argent',
      text: (asset: string) => `Payez en ${asset} : votre portefeuille en dollars est crédité.`,
    },
    {
      path: '/envoyer',
      icon: 'arrow-up' as const,
      title: 'Envoyer',
      text: (asset: string) =>
        `Envoyez des dollars de votre portefeuille en ${asset} vers une adresse.`,
    },
  ];

  ngOnInit(): void {
    void this.api
      .cryptoAvailability()
      .then((a) => this.assets.set(a.enabled ? groupCryptoAssets(a.offers) : []))
      .catch(() => this.assets.set([]))
      .finally(() => this.loading.set(false));
  }
}
