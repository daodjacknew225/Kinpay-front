import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { PARTNER_METHOD_LABELS } from '../../domain';
import type { PartnerMethod } from '../../domain';
import { IconComponent } from '../../shared/ui/icon.component';
import type { IconName } from '../../shared/ui/icon.component';

/** Présentation des moyens de paiement : icône, réseaux acceptés, devise. */
/** Description courte d'un moyen de paiement : opérateurs ou réseaux, devise. */
export interface MethodInfo {
  hint: string;
  unit: string;
}

export const METHOD_META: Record<PartnerMethod, MethodInfo & { icon: IconName }> = {
  MOBILE_MONEY: { icon: 'phone', hint: 'M-Pesa, Orange Money, Airtel Money', unit: 'FC' },
  CARD: { icon: 'card', hint: 'Visa, Mastercard', unit: 'USD' },
  CRYPTO: { icon: 'bitcoin', hint: 'Stablecoins', unit: 'USD' },
};

/** Pastille colorée d'un moyen de paiement (décorative). */
@Component({
  selector: 'kp-payment-method-icon',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class]': '"pm-icon pm-icon--" + method()',
    // Pastille proportionnée à l'icône : 22 → 42 px, 18 → 36 px
    '[style.width.px]': 'size() + 18',
    '[style.height.px]': 'size() + 18',
    '[style.border-radius.px]': 'size() < 22 ? 10 : 12',
  },
  template: `<kp-icon [name]="icon()" [size]="size()" />`,
  styles: `
    :host {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      box-shadow: 0 4px 10px rgba(11, 31, 68, 0.14);
    }
    :host(.pm-icon--MOBILE_MONEY) {
      background: linear-gradient(135deg, #2f6df0 0%, #1a4fc4 60%, #102f86 100%);
    }
    :host(.pm-icon--CARD) {
      background: linear-gradient(135deg, #5b3fd6 0%, #3f2bb0 60%, #2a1d84 100%);
    }
    :host(.pm-icon--CRYPTO) {
      background: linear-gradient(135deg, #0f8f9c 0%, #0a6f80 60%, #084f63 100%);
    }
  `,
})
export class PaymentMethodIconComponent {
  readonly method = input.required<PartnerMethod>();
  readonly size = input(22);
  readonly icon = computed(() => METHOD_META[this.method()].icon);
}

/** Choix du moyen de paiement en liste (mobile money, carte bancaire, crypto) : un clic choisit. */
@Component({
  selector: 'kp-payment-method-picker',
  imports: [IconComponent, PaymentMethodIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pm-list" role="group" [attr.aria-labelledby]="labelledBy()">
      @for (m of methods(); track m) {
        <button
          type="button"
          class="pm"
          [class.is-selected]="selected() === m"
          [attr.data-method]="m"
          [attr.aria-pressed]="selected() === m"
          (click)="selectedChange.emit(m)"
        >
          <kp-payment-method-icon [method]="m" [size]="18" />
          <span class="pm__text">
            <strong>{{ label(m) }}</strong>
            <small>{{ info(m).hint }}</small>
          </span>
          <span class="pm__unit">{{ info(m).unit }}</span>
          <kp-icon class="pm__go" name="chevron-right" [size]="18" />
        </button>
      }
    </div>
  `,
  styles: `
    .pm-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .pm {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 14px;
      text-align: left;
      font: inherit;
      color: var(--text);
      background: var(--surface);
      border: 1.5px solid var(--border);
      border-radius: 12px;
      cursor: pointer;
      transition:
        border-color 0.15s,
        background 0.15s;
    }
    .pm:hover {
      border-color: var(--primary);
      background: var(--primary-soft);
    }
    .pm:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .pm.is-selected {
      border-color: var(--primary);
    }
    .pm__text {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      line-height: 1.3;
    }
    .pm__text strong {
      font-size: 14.5px;
    }
    .pm__text small {
      font-size: 12.5px;
      color: var(--text-muted);
    }
    .pm__unit {
      padding: 2px 8px;
      border-radius: var(--radius-pill);
      background: var(--bg);
      border: 1px solid var(--border);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.02em;
      color: var(--text-muted);
    }
    .pm__go {
      display: inline-flex;
      color: var(--text-muted);
    }
  `,
})
export class PaymentMethodPickerComponent {
  readonly methods = input.required<readonly PartnerMethod[]>();
  readonly selected = input.required<PartnerMethod>();
  /** Identifiant du libellé du groupe (accessibilité). */
  readonly labelledBy = input<string | null>(null);
  /** Description d'un moyen remplacée (mobile money d'un autre pays — D47). */
  readonly overrides = input<Partial<Record<PartnerMethod, MethodInfo>>>({});
  readonly selectedChange = output<PartnerMethod>();

  info(m: PartnerMethod): MethodInfo {
    return this.overrides()[m] ?? METHOD_META[m];
  }

  label(m: PartnerMethod): string {
    return PARTNER_METHOD_LABELS[m];
  }
}

/** Drapeau d'un pays (flag-icons, MIT : public/flags), décoratif. */
@Component({
  selector: 'kp-country-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[style.width.px]': 'size()' },
  template: `<img [src]="'/flags/' + code().toLowerCase() + '.svg'" alt="" />`,
  styles: `
    :host {
      flex: none;
      display: inline-flex;
      aspect-ratio: 4 / 3;
      overflow: hidden;
      border-radius: 6px;
      box-shadow:
        0 0 0 1px rgba(11, 31, 68, 0.1),
        0 2px 6px rgba(11, 31, 68, 0.1);
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
})
export class CountryBadgeComponent {
  readonly code = input.required<string>();
  readonly size = input(36);
}

/** Pays proposé au choix : nom, devise, réseaux mobile money (D47). */
export interface CountryChoice {
  code: string;
  name: string;
  currency: string;
  networks: readonly { name: string }[];
}

/** Au-delà, une recherche s'affiche au-dessus des pays. */
const SEARCH_FROM = 7;

/** Sans accents ni majuscules : « cote d'ivoire » trouve « Côte d’Ivoire ». */
function plain(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'").toLowerCase();
}

/** Pays du mobile money : une carte par pays (drapeau, réseaux, devise), un clic = choisi (D47). */
@Component({
  selector: 'kp-country-picker',
  imports: [IconComponent, CountryBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (countries().length >= searchFrom) {
      <div class="cp-search">
        <kp-icon name="search" [size]="16" />
        <input
          type="search"
          class="input"
          placeholder="Rechercher un pays ou un réseau"
          aria-label="Rechercher un pays ou un réseau"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
      </div>
    }
    <div class="cp-grid" role="group" [attr.aria-labelledby]="labelledBy()">
      @for (c of shown(); track c.code) {
        <button
          type="button"
          class="cp"
          [class.is-selected]="selected() === c.code"
          [attr.data-country]="c.code"
          [attr.aria-pressed]="selected() === c.code"
          (click)="selectedChange.emit(c.code)"
        >
          <kp-country-badge [code]="c.code" [size]="40" />
          <span class="cp__text">
            <strong>{{ c.name }}</strong>
            <small>{{ networks(c) }}</small>
          </span>
          <span class="cp__unit">{{ c.currency === 'CDF' ? 'FC' : c.currency }}</span>
        </button>
      } @empty {
        <p class="cp-empty">Aucun pays ne correspond à « {{ query() }} ».</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .cp-search {
      position: relative;
      display: flex;
      align-items: center;
    }
    .cp-search kp-icon {
      position: absolute;
      left: 12px;
      display: inline-flex;
      color: var(--text-muted);
    }
    .cp-search .input {
      padding-left: 36px;
    }
    .cp-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
      gap: 10px;
    }
    .cp {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 14px;
      text-align: left;
      font: inherit;
      color: var(--text);
      background: var(--surface);
      border: 1.5px solid var(--border);
      border-radius: 14px;
      cursor: pointer;
      transition:
        border-color 0.15s,
        background 0.15s;
    }
    .cp:hover {
      border-color: var(--primary);
      background: var(--primary-soft);
    }
    .cp:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .cp.is-selected {
      border-color: var(--primary);
      background: var(--primary-soft);
      box-shadow: 0 0 0 1px var(--primary);
    }
    .cp__text {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      line-height: 1.3;
    }
    .cp__text strong {
      font-size: 14.5px;
    }
    .cp__text small {
      font-size: 12px;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .cp__unit {
      flex: none;
      padding: 2px 8px;
      border-radius: var(--radius-pill);
      background: var(--bg);
      border: 1px solid var(--border);
      font-size: 11px;
      font-weight: 700;
      color: var(--text-muted);
    }
    .cp-empty {
      grid-column: 1 / -1;
      font-size: 14px;
      color: var(--text-muted);
    }
  `,
})
export class CountryPickerComponent {
  readonly countries = input.required<readonly CountryChoice[]>();
  readonly selected = input.required<string>();
  /** Identifiant du libellé du groupe (accessibilité). */
  readonly labelledBy = input<string | null>(null);
  readonly selectedChange = output<string>();
  readonly searchFrom = SEARCH_FROM;
  readonly query = signal('');
  /** Pays filtrés par nom, devise ou réseau. */
  readonly shown = computed(() => {
    const q = plain(this.query().trim());
    if (!q) return this.countries();
    return this.countries().filter((c) =>
      plain(`${c.name} ${c.currency} ${this.networks(c)}`).includes(q),
    );
  });

  networks(c: CountryChoice): string {
    return c.networks.map((n) => n.name).join(', ');
  }
}
