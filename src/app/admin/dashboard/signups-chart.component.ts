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
import type { DashboardSignupDayDto } from '../../domain';

type SeriesKey = 'clients' | 'agents' | 'merchants';

/**
 * Séries dans un ordre fixe (la couleur suit le type de compte, jamais son rang). Palette vérifiée
 * (validateur dataviz, fond blanc) : séparation daltonisme ΔE ≥ 12,6 ; orange et vert d'eau sous
 * 3:1 de contraste, d'où la légende chiffrée, l'infobulle et la vue en tableau.
 */
export const SIGNUP_SERIES: { key: SeriesKey; label: string; color: string }[] = [
  { key: 'clients', label: 'Clients', color: '#1d5bd6' },
  { key: 'agents', label: 'Agents', color: '#f47230' },
  { key: 'merchants', label: 'Marchands', color: '#00b894' },
];

const TOP = 10;
const PLOT_H = 170;
const AXIS_H = 26;
const LEFT = 34;
const RIGHT = 4;
const GAP = 2;
const MAX_COL = 24;
const HEIGHT = TOP + PLOT_H + AXIS_H;

/** Pas « rond » (1, 2, 5 × 10ⁿ) pour 4 intervalles au plus. */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1, 2, 3, 4];
  const rough = max / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= rough) ?? mag * 10);
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}

/** Colonne à coins supérieurs arrondis (4 px), carrée sur la ligne de base. */
function roundedTop(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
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

const total = (d: DashboardSignupDayDto) => d.clients + d.agents + d.merchants;

/**
 * Inscriptions des 30 derniers jours (D38) : colonnes empilées par type de compte. Survol ou
 * flèches du clavier : détail du jour ; « Voir le tableau » donne tous les chiffres sans survol.
 */
@Component({
  selector: 'kp-signups-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="chart__legend" aria-label="Légende">
      @for (s of series; track s.key) {
        <li>
          <span class="chart__swatch" [style.background]="s.color" aria-hidden="true"></span>
          {{ s.label }} <strong>{{ fmt(totals()[s.key]) }}</strong>
        </li>
      }
    </ul>

    <div
      class="chart__frame"
      tabindex="0"
      role="group"
      [attr.aria-label]="'Inscriptions par jour sur 30 jours. Flèches gauche et droite pour parcourir les jours.'"
      (focus)="active.set(days().length - 1)"
      (blur)="active.set(null)"
      (keydown)="onKey($event)"
      (pointerleave)="active.set(null)"
    >
      <svg [attr.width]="width()" [attr.height]="height" aria-hidden="true">
        @for (t of ticks(); track t) {
          <line
            [attr.x1]="left"
            [attr.x2]="width() - right"
            [attr.y1]="y(t)"
            [attr.y2]="y(t)"
            [class]="t === 0 ? 'chart__base' : 'chart__grid'"
          />
          <text class="chart__tick" [attr.x]="left - 8" [attr.y]="y(t) + 4" text-anchor="end">
            {{ fmt(t) }}
          </text>
        }
        @for (col of columns(); track col.date; let i = $index) {
          <g [class.chart__col--dim]="active() !== null && active() !== i">
            @for (seg of col.segments; track seg.key) {
              <path [attr.d]="seg.d" [attr.fill]="seg.color" />
            }
          </g>
          @if (col.label) {
            <text
              class="chart__tick"
              [attr.x]="col.center"
              [attr.y]="top + plotH + 18"
              text-anchor="middle"
            >
              {{ col.label }}
            </text>
          }
        }
        @for (col of columns(); track col.date; let i = $index) {
          <rect
            class="chart__hit"
            [attr.x]="col.slotX"
            [attr.y]="top"
            [attr.width]="col.slotW"
            [attr.height]="plotH"
            (pointerenter)="active.set(i)"
          />
        }
      </svg>

      @if (empty()) {
        <p class="chart__empty">Aucune inscription sur les 30 derniers jours.</p>
      }

      @if (activeDay(); as d) {
        <div
          class="chart__tooltip"
          [class.chart__tooltip--before]="tooltip().before"
          [style.left.px]="tooltip().left"
          aria-hidden="true"
        >
          <div class="chart__tooltip-date">{{ d.title }}</div>
          @for (row of d.rows; track row.key) {
            <div class="chart__tooltip-row">
              <span class="chart__key" [style.background]="row.color"></span>
              <strong>{{ fmt(row.value) }}</strong> {{ row.label }}
            </div>
          }
          <div class="chart__tooltip-total">
            Total <strong>{{ fmt(d.total) }}</strong>
          </div>
        </div>
      }
    </div>
    <p class="visually-hidden" aria-live="polite">{{ announce() }}</p>

    <button type="button" class="link-button chart__toggle" (click)="showTable.set(!showTable())">
      {{ showTable() ? 'Masquer le tableau' : 'Voir le tableau' }}
    </button>
    @if (showTable()) {
      <div class="chart__table">
        <table class="table table--compact">
          <caption class="visually-hidden">
            Inscriptions par jour, du plus récent au plus ancien
          </caption>
          <thead>
            <tr>
              <th scope="col">Jour</th>
              @for (s of series; track s.key) {
                <th scope="col" class="num">{{ s.label }}</th>
              }
              <th scope="col" class="num">Total</th>
            </tr>
          </thead>
          <tbody>
            @for (d of recentFirst(); track d.date) {
              <tr>
                <th scope="row" class="chart__row-head">{{ long(d.date) }}</th>
                <td class="num tabular">{{ fmt(d.clients) }}</td>
                <td class="num tabular">{{ fmt(d.agents) }}</td>
                <td class="num tabular">{{ fmt(d.merchants) }}</td>
                <td class="num tabular">
                  <strong>{{ fmt(sum(d)) }}</strong>
                </td>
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
      gap: 12px;
      min-width: 0;
    }
    .chart__legend {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 6px 18px;
      font-size: 13px;
      color: var(--text-muted);

      li {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      strong {
        color: var(--text);
        font-weight: 600;
      }
    }
    .chart__swatch {
      width: 10px;
      height: 10px;
      border-radius: 2px;
    }
    .chart__frame {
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
    .chart__grid {
      stroke: var(--divider);
      stroke-width: 1;
    }
    .chart__base {
      stroke: var(--input-border);
      stroke-width: 1;
    }
    .chart__tick {
      font-size: 11px;
      fill: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    g {
      transition: opacity 0.12s;
    }
    .chart__col--dim {
      opacity: 0.35;
    }
    .chart__hit {
      fill: transparent;
      cursor: default;
    }
    .chart__empty {
      position: absolute;
      inset: 0 0 26px 34px;
      margin: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      color: var(--text-muted);
      pointer-events: none;
    }
    .chart__tooltip {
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

      strong {
        color: var(--text);
        font-weight: 700;
      }
    }
    .chart__tooltip--before {
      transform: translateX(-100%);
    }
    .chart__tooltip-date {
      margin-bottom: 6px;
      font-weight: 600;
      color: var(--text);
    }
    .chart__tooltip-row {
      display: flex;
      align-items: center;
      gap: 8px;
      line-height: 1.7;
    }
    .chart__key {
      width: 12px;
      height: 2px;
      border-radius: 1px;
    }
    .chart__tooltip-total {
      margin-top: 6px;
      padding-top: 6px;
      border-top: 1px solid var(--divider);
    }
    .chart__toggle {
      align-self: flex-start;
      font-size: 13px;
    }
    .chart__table {
      max-height: 280px;
      overflow: auto;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
    }
    .chart__row-head {
      font-weight: 500;
      text-align: left;
      white-space: nowrap;
    }
  `,
})
export class SignupsChartComponent {
  readonly days = input.required<DashboardSignupDayDto[]>();

  readonly series = SIGNUP_SERIES;
  readonly height = HEIGHT;
  readonly top = TOP;
  readonly plotH = PLOT_H;
  readonly left = LEFT;
  readonly right = RIGHT;

  readonly width = signal(640);
  readonly active = signal<number | null>(null);
  readonly showTable = signal(false);

  readonly totals = computed(() => {
    const t = { clients: 0, agents: 0, merchants: 0 };
    for (const d of this.days()) {
      t.clients += d.clients;
      t.agents += d.agents;
      t.merchants += d.merchants;
    }
    return t;
  });
  readonly empty = computed(() => this.days().every((d) => total(d) === 0));
  readonly ticks = computed(() => niceTicks(Math.max(0, ...this.days().map(total))));
  readonly recentFirst = computed(() => [...this.days()].reverse());

  readonly columns = computed(() => {
    const days = this.days();
    const plotW = Math.max(60, this.width() - LEFT - RIGHT);
    const slotW = plotW / Math.max(1, days.length);
    const colW = Math.min(MAX_COL, Math.max(3, slotW * 0.66));
    const top = this.ticks().at(-1)!;
    const scale = PLOT_H / top;
    return days.map((d, i) => {
      const slotX = LEFT + i * slotW;
      const x = slotX + (slotW - colW) / 2;
      const parts = SIGNUP_SERIES.filter((s) => d[s.key] > 0);
      let base = TOP + PLOT_H;
      const segments = parts.map((s, k) => {
        // Un vide de 2 px (couleur du fond) sépare les segments empilés
        const start = k === 0 ? base : base - GAP;
        const h = Math.max(1.5, d[s.key] * scale - (k === 0 ? 0 : GAP));
        const yTop = start - h;
        base = yTop;
        const d2 =
          k === parts.length - 1
            ? roundedTop(x, yTop, colW, h)
            : `M${x},${yTop}h${colW}v${h}h${-colW}Z`;
        return { key: s.key, color: s.color, d: d2 };
      });
      const fromEnd = days.length - 1 - i;
      const label =
        fromEnd === 0
          ? 'Auj.'
          : fromEnd % 7 === 0
            ? dayLabel(d.date, { day: 'numeric', month: 'short' })
            : null;
      return { date: d.date, slotX, slotW, center: slotX + slotW / 2, segments, label };
    });
  });

  readonly activeDay = computed(() => {
    const i = this.active();
    const d = i === null ? undefined : this.days()[i];
    if (!d) return null;
    return {
      title: longDay(d.date),
      total: total(d),
      rows: SIGNUP_SERIES.map((s) => ({ ...s, value: d[s.key] })),
    };
  });
  /**
   * L'infobulle se place à côté de la colonne, sans la cacher : à droite dans la première moitié
   * du graphique, à gauche dans la seconde.
   */
  readonly tooltip = computed(() => {
    const i = this.active();
    const col = i === null ? undefined : this.columns()[i];
    if (!col) return { left: 0, before: false };
    const before = col.center > this.width() / 2;
    return { left: before ? col.center - 14 : col.center + 14, before };
  });
  /** Lu par les lecteurs d'écran quand on parcourt les jours au clavier. */
  readonly announce = computed(() => {
    const d = this.activeDay();
    if (!d) return '';
    const parts = d.rows.map((r) => `${r.label} ${r.value}`).join(', ');
    return `${d.title} : ${d.total} inscription${d.total > 1 ? 's' : ''} (${parts}).`;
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

  sum(d: DashboardSignupDayDto): number {
    return total(d);
  }

  long(date: string): string {
    return longDay(date);
  }

  y(value: number): number {
    return TOP + PLOT_H - (value / this.ticks().at(-1)!) * PLOT_H;
  }

  onKey(event: KeyboardEvent): void {
    const last = this.days().length - 1;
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
    if (event.key === 'Escape') {
      this.active.set(null);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    this.active.set(Math.min(Math.max(next, 0), last));
  }
}
