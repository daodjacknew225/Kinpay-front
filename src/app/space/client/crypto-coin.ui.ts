import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Pastille d'une cryptomonnaie : son logo, ou son code sur la couleur de la crypto (décorative). */
@Component({
  selector: 'kp-crypto-coin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[attr.data-coin]': 'asset()',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.font-size.px]': 'size() * 0.27',
    '[class.has-logo]': '!!logo()',
  },
  template: `@if (logo(); as src) {
      <img [src]="src" alt="" />
    } @else {
      {{ asset() }}
    }`,
  styles: `
    :host {
      flex: none;
      border-radius: 50%;
      display: grid;
      place-items: center;
      font-weight: 800;
      color: #fff;
      background: #26a17b;
    }
    :host(.has-logo) {
      overflow: hidden;
      background: #fff;
      box-shadow: inset 0 0 0 1px rgba(11, 31, 68, 0.08);
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    :host([data-coin='USDC']) {
      background: #2775ca;
    }
    :host([data-coin='BTC']) {
      background: #f7931a;
    }
    :host([data-coin='ETH']) {
      background: #627eea;
    }
    :host([data-coin='BNB']) {
      color: #3a2a00;
      background: #f3ba2f;
    }
  `,
})
export class CryptoCoinComponent {
  readonly asset = input.required<string>();
  readonly size = input(42);
  /** Logo choisi dans la console ; sans logo, la pastille colorée avec le code. */
  readonly logo = input<string | null | undefined>(null);
}

/** « Tether (USDT) » → « Tether ». */
export function cryptoShortName(assetName: string): string {
  return assetName.replace(/\s*\([^)]*\)$/, '') || assetName;
}

/** Segment d'URL d'une paire : « usdt-trc20 ». */
export function cryptoSlug(o: { asset: string; network: string }): string {
  return `${o.asset}-${o.network}`.toLowerCase();
}

/** Paire désignée par l'URL : « usdt-trc20 » (une paire) ou « usdt » (tous ses réseaux). */
export function matchesCryptoParam(
  o: { asset: string; network: string },
  param: string | null,
): boolean {
  if (!param) return true;
  const p = param.toUpperCase();
  return p.includes('-') ? `${o.asset}-${o.network}` === p : o.asset === p;
}

/** « usdt-trc20 » → « USDT (TRC20) » ; « btc-btc » → « BTC » ; « usdt » → « USDT ». */
export function cryptoParamLabel(param: string): string {
  const [asset = '', network] = param.toUpperCase().split('-');
  return network && network !== asset ? `${asset} (${network})` : asset;
}
