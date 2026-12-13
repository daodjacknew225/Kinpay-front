import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Pastille d'une cryptomonnaie : son code sur la couleur de la crypto (décorative). */
@Component({
  selector: 'kp-crypto-coin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[attr.data-coin]': 'asset()',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.font-size.px]': 'size() * 0.27',
  },
  template: `{{ asset() }}`,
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
}

/** « Tether (USDT) » → « Tether ». */
export function cryptoShortName(assetName: string): string {
  return assetName.replace(/\s*\([^)]*\)$/, '') || assetName;
}
