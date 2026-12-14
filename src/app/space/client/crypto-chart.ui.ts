import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

export interface ChartPoint {
  t: number;
  price: number;
}

const W = 360;
const H = 150;
/** Marge verticale : la courbe ne touche ni le haut ni le bas. */
const PAD = 10;

/** Couleur de la courbe par crypto (assombrie si la couleur de la marque est trop claire). */
const LINE_COLORS: Record<string, string> = {
  USDT: '#1f8a68',
  USDC: '#2775ca',
  BTC: '#e8850f',
  ETH: '#4f6bd8',
  BNB: '#c99412',
};

/**
 * Courbe de prix d'une crypto (une seule série : pas de légende). Le survol (souris ou doigt)
 * place un repère vertical et émet le point visé ; la page affiche alors son prix et sa date.
 */
@Component({
  selector: 'kp-crypto-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ch"
      role="img"
      [attr.aria-label]="summary()"
      (pointermove)="onMove($event)"
      (pointerdown)="onMove($event)"
      (pointerleave)="leave()"
      (pointercancel)="leave()"
    >
      <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient [attr.id]="gradientId" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" [attr.stop-color]="color()" stop-opacity="0.22" />
            <stop offset="100%" [attr.stop-color]="color()" stop-opacity="0" />
          </linearGradient>
        </defs>
        <path [attr.d]="geometry().area" [attr.fill]="'url(#' + gradientId + ')'" />
        <path
          [attr.d]="geometry().line"
          fill="none"
          [attr.stroke]="color()"
          stroke-width="2"
          stroke-linejoin="round"
          stroke-linecap="round"
          vector-effect="non-scaling-stroke"
        />
        @if (active(); as a) {
          <line
            [attr.x1]="a.x"
            [attr.x2]="a.x"
            y1="0"
            [attr.y2]="h"
            stroke="currentColor"
            stroke-opacity="0.25"
            stroke-dasharray="3 3"
            vector-effect="non-scaling-stroke"
          />
        }
      </svg>
      @if (active(); as a) {
        <span
          class="ch__dot"
          [style.left.%]="(a.x / w) * 100"
          [style.top.%]="(a.y / h) * 100"
          [style.background]="color()"
        ></span>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .ch {
      position: relative;
      height: 150px;
      color: var(--text);
      touch-action: pan-y;
      cursor: crosshair;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .ch__dot {
      position: absolute;
      width: 10px;
      height: 10px;
      margin: -5px 0 0 -5px;
      border-radius: 50%;
      box-shadow: 0 0 0 2px var(--surface);
      pointer-events: none;
    }
  `,
})
export class CryptoChartComponent {
  readonly points = input.required<readonly ChartPoint[]>();
  readonly asset = input('');
  /** Point survolé, ou null quand le pointeur quitte la courbe. */
  readonly hovered = output<ChartPoint | null>();

  readonly w = W;
  readonly h = H;
  readonly gradientId = `kp-chart-${Math.random().toString(36).slice(2, 9)}`;
  private readonly index = signal<number | null>(null);

  readonly color = computed(() => LINE_COLORS[this.asset()] ?? '#2c6ae6');

  private readonly scaled = computed(() => {
    const pts = this.points();
    if (pts.length < 2) return [];
    const t0 = pts[0]!.t;
    const span = pts[pts.length - 1]!.t - t0 || 1;
    const prices = pts.map((p) => p.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min || 1;
    return pts.map((p) => ({
      x: ((p.t - t0) / span) * W,
      y: PAD + (1 - (p.price - min) / range) * (H - 2 * PAD),
    }));
  });

  readonly geometry = computed(() => {
    const s = this.scaled();
    if (s.length < 2) return { line: '', area: '' };
    const line = s.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join('');
    return { line, area: `${line}L${W},${H}L0,${H}Z` };
  });

  readonly active = computed(() => {
    const i = this.index();
    return i === null ? null : (this.scaled()[i] ?? null);
  });

  /** Résumé lu par les lecteurs d'écran : plus bas, plus haut, dernier prix. */
  readonly summary = computed(() => {
    const prices = this.points().map((p) => p.price);
    if (prices.length < 2) return 'Courbe de prix indisponible';
    const f = (n: number) => usdPrice(n);
    return `Courbe de prix : plus bas ${f(Math.min(...prices))}, plus haut ${f(
      Math.max(...prices),
    )}, dernier ${f(prices[prices.length - 1]!)}`;
  });

  onMove(event: PointerEvent): void {
    const pts = this.points();
    if (pts.length < 2) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / (box.width || 1)));
    const i = Math.round(ratio * (pts.length - 1));
    if (i !== this.index()) {
      this.index.set(i);
      this.hovered.emit(pts[i]!);
    }
  }

  leave(): void {
    if (this.index() === null) return;
    this.index.set(null);
    this.hovered.emit(null);
  }
}

/** Prix en dollars : « 47 970,36 $ », « 0,9998 $ » sous 1 $ ; 2 à 4 décimales selon le prix. */
export function usdPrice(value: number | string): string {
  const n = Number(value);
  const decimals = n >= 1 ? 2 : 4;
  return `${new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n)} $`;
}
