import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { HOME_COUNTRY, HOME_USD_COUNTRY, PARTNER_METHOD_LABELS } from '../../domain';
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
  template: `<img [src]="'/flags/' + flag() + '.svg'" alt="" />`,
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
  /** RD Congo en dollars (XC) : drapeau de la RD Congo. */
  readonly flag = computed(() =>
    this.code() === HOME_USD_COUNTRY ? HOME_COUNTRY.toLowerCase() : this.code().toLowerCase(),
  );
}

/** Pays proposé au choix : nom, devise, indicatif, réseaux mobile money (D47). */
export interface CountryChoice {
  code: string;
  name: string;
  currency: string;
  dialCode: string;
  networks: readonly { name: string }[];
}

/** Au-delà, une recherche s'affiche en tête de la liste. */
const SEARCH_FROM = 7;

/** Sans accents ni majuscules : « cote d'ivoire » trouve « Côte d’Ivoire ». */
function plain(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, "'")
    .toLowerCase();
}

/**
 * Liste déroulante des pays du mobile money : drapeau, nom, indicatif (D47). Clavier : flèches,
 * Entrée, Échap ; recherche par nom, devise ou réseau à partir de 7 pays.
 */
@Component({
  selector: 'kp-country-select',
  imports: [IconComponent, CountryBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'outside($event)', '(keydown)': 'key($event)' },
  template: `
    <button
      #trigger
      type="button"
      class="cs__trigger"
      aria-haspopup="listbox"
      [attr.aria-expanded]="open()"
      [attr.aria-labelledby]="labelledBy()"
      (click)="toggle()"
    >
      @if (current(); as c) {
        <kp-country-badge [code]="c.code" [size]="26" />
        <span class="cs__name">{{ c.name }}</span>
        <span class="cs__dial">{{ c.dialCode }}</span>
      }
      <kp-icon name="chevron-down" [size]="18" />
    </button>
    @if (open()) {
      <div class="cs__panel">
        @if (countries().length >= searchFrom) {
          <input
            #search
            type="search"
            class="input"
            placeholder="Rechercher un pays ou un réseau"
            aria-label="Rechercher un pays ou un réseau"
            [value]="query()"
            (input)="filter($any($event.target).value)"
          />
        }
        <ul class="cs__list" role="listbox" [attr.aria-labelledby]="labelledBy()">
          @for (c of shown(); track c.code; let i = $index) {
            <li
              role="option"
              class="cs__option"
              [class.is-active]="i === active()"
              [attr.data-country]="c.code"
              [attr.aria-selected]="c.code === selected()"
              tabindex="-1"
              (click)="pick(c.code)"
              (keydown.enter)="pick(c.code)"
              (mouseenter)="active.set(i)"
            >
              <kp-country-badge [code]="c.code" [size]="28" />
              <span class="cs__text">
                <strong>{{ c.name }}</strong>
                <small>{{ networks(c) }}</small>
              </span>
              <span class="cs__dial">{{ c.dialCode }}</span>
            </li>
          } @empty {
            <li class="cs__empty">Aucun pays ne correspond à « {{ query() }} ».</li>
          }
        </ul>
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      max-width: 460px;
    }
    .cs__trigger {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      height: 48px;
      padding: 0 12px;
      font: inherit;
      color: var(--text);
      text-align: left;
      background: var(--surface);
      border: 1.5px solid var(--input-border);
      border-radius: 12px;
      cursor: pointer;
    }
    .cs__trigger:hover,
    .cs__trigger[aria-expanded='true'] {
      border-color: var(--primary);
    }
    .cs__trigger kp-icon {
      display: inline-flex;
      color: var(--text-muted);
    }
    .cs__name {
      flex: 1;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .cs__dial {
      flex: none;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
    }
    .cs__panel {
      position: absolute;
      z-index: 20;
      top: calc(100% + 6px);
      left: 0;
      right: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 8px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      box-shadow: 0 12px 32px rgba(11, 31, 68, 0.16);
    }
    .cs__list {
      max-height: 300px;
      margin: 0;
      padding: 0;
      overflow-y: auto;
      list-style: none;
    }
    .cs__option {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 8px;
      cursor: pointer;
    }
    .cs__option.is-active {
      background: var(--primary-soft);
    }
    .cs__option[aria-selected='true'] strong {
      color: var(--primary);
    }
    .cs__text {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      line-height: 1.3;
    }
    .cs__text small {
      font-size: 12px;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .cs__empty {
      padding: 8px 10px;
      font-size: 14px;
      color: var(--text-muted);
    }
  `,
})
export class CountrySelectComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');
  readonly countries = input.required<readonly CountryChoice[]>();
  readonly selected = input.required<string>();
  /** Identifiant du libellé du champ (accessibilité). */
  readonly labelledBy = input<string | null>(null);
  readonly selectedChange = output<string>();
  readonly searchFrom = SEARCH_FROM;
  readonly open = signal(false);
  readonly query = signal('');
  /** Option mise en évidence (souris ou flèches). */
  readonly active = signal(0);
  readonly current = computed(() => this.countries().find((c) => c.code === this.selected()));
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

  toggle(): void {
    if (this.open()) {
      this.close();
      return;
    }
    this.query.set('');
    this.active.set(
      Math.max(
        0,
        this.shown().findIndex((c) => c.code === this.selected()),
      ),
    );
    this.open.set(true);
    setTimeout(() => this.search()?.nativeElement.focus());
  }

  filter(value: string): void {
    this.query.set(value);
    this.active.set(0);
  }

  pick(code: string): void {
    this.selectedChange.emit(code);
    this.close();
    this.trigger().nativeElement.focus();
  }

  close(): void {
    this.open.set(false);
  }

  outside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  key(event: KeyboardEvent): void {
    if (!this.open()) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.toggle();
      }
      return;
    }
    const last = this.shown().length - 1;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = Math.min(last, Math.max(0, this.active() + step));
      this.active.set(next);
      this.host.nativeElement
        .querySelectorAll('.cs__option')
        [next]?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      const c = this.shown()[this.active()];
      if (c) {
        event.preventDefault();
        this.pick(c.code);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      this.trigger().nativeElement.focus();
    }
  }
}
