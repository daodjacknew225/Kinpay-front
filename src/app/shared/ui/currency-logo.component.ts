import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

/**
 * Logo d'une devise (D31) : l'image téléversée, sinon une pastille avec le symbole
 * (bleue pour une monnaie, orange pour une crypto). Décoratif : le code est toujours écrit à côté.
 */
@Component({
  selector: 'kp-currency-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.--logo-size.px]': 'size()',
    '[style.--logo-scale]': 'scale()',
  },
  template: `
    @if (src() && src() !== failedSrc()) {
      <img class="logo logo--image" [src]="src()" alt="" (error)="failedSrc.set(src())" />
    } @else {
      <span class="logo" [class.logo--crypto]="kind() === 'CRYPTO'">{{ fallback() }}</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      width: var(--logo-size);
      height: var(--logo-size);
    }
    .logo {
      width: 100%;
      height: 100%;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #2c6ae6 0%, var(--primary) 100%);
      color: #fff;
      font-weight: 700;
      font-size: calc(var(--logo-size) * var(--logo-scale));
      line-height: 1;
      letter-spacing: -0.01em;
      overflow: hidden;
      box-shadow: 0 2px 6px rgba(29, 91, 214, 0.25);
    }
    .logo--crypto {
      background: linear-gradient(135deg, #f7a531 0%, #e07b00 100%);
      box-shadow: 0 2px 6px rgba(224, 123, 0, 0.25);
    }
    .logo--image {
      object-fit: contain;
      background: var(--surface);
      border: 1px solid var(--border);
      padding: 4px;
      box-shadow: none;
      box-sizing: border-box;
    }
  `,
})
export class CurrencyLogoComponent {
  /** Adresse du logo (CurrencyDto.logoUrl ou aperçu local) ; null = pastille. */
  readonly src = input<string | null>(null);
  readonly symbol = input.required<string>();
  readonly kind = input<'FIAT' | 'CRYPTO'>('FIAT');
  readonly size = input(44);

  /** Image illisible ou supprimée : pastille à la place (jusqu'à ce que l'adresse change). */
  readonly failedSrc = signal<string | null>(null);
  readonly fallback = computed(() => this.symbol().slice(0, 4));
  /** Taille du texte selon sa longueur : « ₿ » en grand, « USDT » plus petit pour tenir. */
  readonly scale = computed(() => [0.42, 0.42, 0.38, 0.3, 0.24][this.fallback().length] ?? 0.24);
}
