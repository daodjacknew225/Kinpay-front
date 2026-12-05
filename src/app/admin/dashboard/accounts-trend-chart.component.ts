import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { formatNumber } from '../../domain';

/** Un point de la courbe : nombre total de comptes à la fin du jour, et inscrits ce jour-là. */
export interface TrendPoint {
  /** « AAAA-MM-JJ » (heure de Kinshasa). */
  date: string;
  total: number;
  added: number;
}

const TOP = 34;
const PLOT_H = 170;
const AXIS_H = 26;
const LEFT = 44;
const RIGHT = 16;
const HEIGHT = TOP + PLOT_H + AXIS_H;
/** Couleur de la série (bleu de la charte) ; aire à 10 % d'opacité. */
const COLOR = '#1d5bd6';

/** Graduations rondes (1, 2, 5 × 10ⁿ), 4 intervalles au plus, depuis 0. */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1, 2, 3, 4];
  const rough = max / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= rough) ?? mag * 10);
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}

function dayLabel(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...options }).format(
    new Date(`${date}T12:00:00Z`),
  );
}

function longDay(date: string): string {
  const text = dayLabel(date, { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toLocaleUpperCase('fr') + text.slice(1);
}

/**
 * Évolution du nombre de comptes (tableau de bord, D38) : courbe d'une seule série avec son aire,
 * valeur du dernier jour en étiquette. Survol ou flèches du clavier : repère vertical et détail du
 * jour ; « Voir le tableau » donne tous les chiffres sans survol.
 */
@Component({
  selector: 'kp-accounts-trend-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="trend__frame"
      tabindex="0"
      role="group"
      [attr.aria-label]="'Nombre de comptes jour par jour. Flèches gauche et droite pour parcourir les jours.'"
      (focus)="active.set(points().length - 1)"
      (blur)="active.set(null)"
      (keydown)="onKey($event)"
    >
      <svg
        [attr.width]="width()"
        [attr.height]="height"
        aria-hidden="true"
        (pointermove)="onPointer($event)"
        (pointerleave)="active.set(null)"
      >
        <defs>
          <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" [attr.stop-color]="color" stop-opacity="0.18" />
            <stop offset="1" [attr.stop-color]="color" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        @for (t of ticks(); track t) {
          <line
            [attr.x1]="left"
            [attr.x2]="width() - right"
            [attr.y1]="y(t)"
            [attr.y2]="y(t)"
            [class]="t === 0 ? 'trend__base' : 'trend__grid'"
          />
          <text class="trend__tick" [attr.x]="left - 10" [attr.y]="y(t) + 4" text-anchor="end">
            {{ fmt(t) }}
          </text>
        }
        @for (p of geometry().points; track p.date) {
          @if (p.label) {
            <text
              class="trend__tick"
              [attr.x]="p.x"
              [attr.y]="top + plotH + 18"
              [attr.text-anchor]="p.anchor"
            >
              {{ p.label }}
            </text>
          }
        }
        <path [attr.d]="geometry().area" fill="url(#trend-fill)" />
        <path
          [attr.d]="geometry().line"
          fill="none"
          [attr.stroke]="color"
          stroke-width="2"
          stroke-linejoin="round"
          stroke-linecap="round"
        />
        @if (activePoint(); as a) {
          <line
            class="trend__cross"
            [attr.x1]="a.x"
            [attr.x2]="a.x"
            [attr.y1]="top"
            [attr.y2]="top + plotH"
          />
        }
        @for (p of geometry().points; track p.date; let i = $index) {
          @if (showDots() || i === points().length - 1 || i === active()) {
            <circle
              [attr.cx]="p.x"
              [attr.cy]="p.y"
              [attr.r]="i === active() ? 6 : 4.5"
              [attr.fill]="color"
              class="trend__dot"
            />
          }
        }
      </svg>

      <!-- Valeur du dernier jour (masquée pendant la lecture d'un jour : l'infobulle la donne) -->
      @if (active() === null && last(); as l) {
        <span class="trend__end" [style.left.px]="l.x" [style.top.px]="l.y - 34">
          {{ fmt(l.total) }}
        </span>
      }

      @if (activeDetail(); as d) {
        <div
          class="trend__tooltip"
          [class.trend__tooltip--before]="d.before"
          [style.left.px]="d.left"
          aria-hidden="true"
        >
          <div class="trend__tooltip-date">{{ d.title }}</div>
          <div class="trend__tooltip-row">
            <span class="trend__key"></span><strong>{{ fmt(d.total) }}</strong> comptes
          </div>
          <div class="trend__tooltip-sub">
            {{ d.added > 0 ? '+' + fmt(d.added) + ' inscrits ce jour' : 'Aucune inscription' }}
          </div>
        </div>
      }
    </div>
    <p class="visually-hidden" aria-live="polite">{{ announce() }}</p>

    <button type="button" class="link-button trend__toggle" (click)="showTable.set(!showTable())">
      {{ showTable() ? 'Masquer le tableau' : 'Voir le tableau' }}
    </button>
    @if (showTable()) {
      <div class="trend__table">
        <table class="table table--compact">
          <caption class="visually-hidden">
            Nombre de comptes par jour, du plus récent au plus ancien
          </caption>
          <thead>
            <tr>
              <th scope="col">Jour</th>
              <th scope="col" class="num">Comptes</th>
              <th scope="col" class="num">Inscrits</th>
            </tr>
          </thead>
          <tbody>
            @for (p of recentFirst(); track p.date) {
              <tr>
                <th scope="row" class="trend__row-head">{{ long(p.date) }}</th>
                <td class="num tabular">{{ fmt(p.total) }}</td>
                <td class="num tabular">{{ fmt(p.added) }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
    }
    .trend__frame {
      position: relative;
      border-radius: var(--radius-sm);

      &:focus-visible {
        outline: 2px solid var(--primary);
        outline-offset: 4px;
      }
    }
    svg {
      display: block;
      overflow: visible;
    }
    .trend__grid {
      stroke: var(--divider);
      stroke-width: 1;
    }
    .trend__base {
      stroke: var(--input-border);
      stroke-width: 1;
    }
    .trend__tick {
      font-size: 11px;
      fill: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    .trend__cross {
      stroke: var(--input-border);
      stroke-width: 1;
    }
    // Anneau de la couleur du fond : le point reste lisible sur la courbe
    .trend__dot {
      stroke: var(--surface);
      stroke-width: 2;
    }
    .trend__end {
      position: absolute;
      transform: translateX(-100%);
      padding: 3px 8px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--surface);
      box-shadow: 0 2px 6px rgba(11, 31, 68, 0.08);
      font-size: 12px;
      font-weight: 700;
      color: var(--text);
      white-space: nowrap;
      pointer-events: none;
    }
    .trend__tooltip {
      position: absolute;
      top: 0;
      min-width: 150px;
      padding: 10px 12px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      box-shadow: var(--shadow-menu);
      font-size: 13px;
      color: var(--text-muted);
      pointer-events: none;
      white-space: nowrap;
      z-index: 1;

      strong {
        color: var(--text);
        font-weight: 700;
      }
    }
    .trend__tooltip--before {
      transform: translateX(-100%);
    }
    .trend__tooltip-date {
      margin-bottom: 6px;
      font-weight: 600;
      color: var(--text);
    }
    .trend__tooltip-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .trend__key {
      width: 12px;
      height: 2px;
      border-radius: 1px;
      background: #1d5bd6;
    }
    .trend__tooltip-sub {
      margin-top: 4px;
      font-size: 12px;
    }
    .trend__toggle {
      align-self: flex-start;
      font-size: 13px;
    }
    .trend__table {
      max-height: 260px;
      overflow: auto;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
    }
    .trend__row-head {
      font-weight: 500;
      text-align: left;
      white-space: nowrap;
    }
  `,
})
export class AccountsTrendChartComponent {
  readonly points = input.required<TrendPoint[]>();

  readonly color = COLOR;
  readonly height = HEIGHT;
  readonly top = TOP;
  readonly plotH = PLOT_H;
  readonly left = LEFT;
  readonly right = RIGHT;

  readonly width = signal(560);
  readonly active = signal<number | null>(null);
  readonly showTable = signal(false);

  /** Points marqués sur une période courte ; sur 30 jours, seulement le dernier et celui survolé. */
  readonly showDots = computed(() => this.points().length <= 10);
  readonly ticks = computed(() => niceTicks(Math.max(0, ...this.points().map((p) => p.total))));
  readonly recentFirst = computed(() => [...this.points()].reverse());

  readonly geometry = computed(() => {
    const pts = this.points();
    const plotW = Math.max(60, this.width() - LEFT - RIGHT);
    const step = pts.length > 1 ? plotW / (pts.length - 1) : 0;
    const top = this.ticks().at(-1)!;
    // Repères de date : chaque jour sur 7 jours, une semaine sur deux… sur 30 jours
    const every = pts.length <= 10 ? 1 : 7;
    const points = pts.map((p, i) => {
      const x = LEFT + i * step;
      const y = TOP + PLOT_H - (p.total / top) * PLOT_H;
      const fromEnd = pts.length - 1 - i;
      const label =
        fromEnd % every === 0 ? dayLabel(p.date, { day: 'numeric', month: 'short' }) : null;
      const anchor = i === 0 ? 'start' : fromEnd === 0 ? 'end' : 'middle';
      return { date: p.date, x, y, label, anchor };
    });
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join('');
    const base = TOP + PLOT_H;
    const area = points.length
      ? `${line}L${points.at(-1)!.x},${base}L${points[0]!.x},${base}Z`
      : '';
    return { points, line, area, step };
  });

  readonly last = computed(() => {
    const p = this.geometry().points.at(-1);
    const v = this.points().at(-1);
    return p && v ? { x: p.x, y: p.y, total: v.total } : null;
  });
  readonly activePoint = computed(() => {
    const i = this.active();
    return i === null ? null : (this.geometry().points[i] ?? null);
  });
  /** Détail du jour, placé à côté du repère sans cacher la courbe. */
  readonly activeDetail = computed(() => {
    const i = this.active();
    const p = i === null ? undefined : this.points()[i];
    const g = i === null ? undefined : this.geometry().points[i];
    if (!p || !g) return null;
    const before = g.x > this.width() / 2;
    return {
      title: longDay(p.date),
      total: p.total,
      added: p.added,
      before,
      left: before ? g.x - 14 : g.x + 14,
    };
  });
  readonly announce = computed(() => {
    const d = this.activeDetail();
    if (!d) return '';
    return `${d.title} : ${d.total} comptes, ${d.added} inscrit${d.added > 1 ? 's' : ''} ce jour.`;
  });

  constructor() {
    const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(([entry]) => {
        const w = Math.floor(entry?.contentRect.width ?? 0);
        if (w > 0) this.width.set(w);
      });
      observer.observe(host);
      inject(DestroyRef).onDestroy(() => observer.disconnect());
    }
  }

  fmt(value: number): string {
    return formatNumber(value);
  }

  long(date: string): string {
    return longDay(date);
  }

  y(value: number): number {
    return TOP + PLOT_H - (value / this.ticks().at(-1)!) * PLOT_H;
  }

  /** Le repère se cale sur le jour le plus proche du pointeur. */
  onPointer(event: PointerEvent): void {
    const svg = event.currentTarget as SVGSVGElement;
    const x = event.clientX - svg.getBoundingClientRect().left;
    const { step } = this.geometry();
    const n = this.points().length;
    if (!n) return;
    const i = step ? Math.round((x - LEFT) / step) : 0;
    this.active.set(Math.min(Math.max(i, 0), n - 1));
  }

  onKey(event: KeyboardEvent): void {
    const last = this.points().length - 1;
    if (event.key === 'Escape') {
      this.active.set(null);
      return;
    }
    const current = this.active() ?? last;
    const next =
      event.key === 'ArrowLeft'
        ? current - 1
        : event.key === 'ArrowRight'
          ? current + 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    this.active.set(Math.min(Math.max(next, 0), last));
  }
}
