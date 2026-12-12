import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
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

/** Pastille d'un pays : son code (CD, CI…), les drapeaux emoji ne s'affichant pas partout. */
@Component({
  selector: 'kp-country-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class.is-home]': 'code() === "CD"' },
  template: `{{ code() }}`,
  styles: `
    :host {
      flex: none;
      width: 36px;
      height: 36px;
      border-radius: 10px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 12.5px;
      font-weight: 800;
      letter-spacing: 0.04em;
      color: var(--primary);
      background: var(--primary-soft);
    }
    :host(.is-home) {
      color: #ffffff;
      background: linear-gradient(135deg, #2f6df0 0%, #1a4fc4 60%, #102f86 100%);
    }
  `,
})
export class CountryBadgeComponent {
  readonly code = input.required<string>();
}

/** Pays proposé au choix : nom, devise, réseaux mobile money (D47). */
export interface CountryChoice {
  code: string;
  name: string;
  currency: string;
  networks: readonly { name: string }[];
}

/** Liste des pays du mobile money : un pays par ligne, un clic = choisi (D47). */
@Component({
  selector: 'kp-country-picker',
  imports: [IconComponent, CountryBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cp-list" role="group" [attr.aria-labelledby]="labelledBy()">
      @for (c of countries(); track c.code) {
        <button
          type="button"
          class="cp"
          [class.is-selected]="selected() === c.code"
          [attr.data-country]="c.code"
          [attr.aria-pressed]="selected() === c.code"
          (click)="selectedChange.emit(c.code)"
        >
          <kp-country-badge [code]="c.code" />
          <span class="cp__text">
            <strong>{{ c.name }}</strong>
            <small>{{ networks(c) }}</small>
          </span>
          <span class="cp__unit">{{ c.currency === 'CDF' ? 'FC' : c.currency }}</span>
          <kp-icon class="cp__go" name="chevron-right" [size]="18" />
        </button>
      }
    </div>
  `,
  styles: `
    .cp-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .cp {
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
      font-size: 12.5px;
      color: var(--text-muted);
    }
    .cp__unit {
      padding: 2px 8px;
      border-radius: var(--radius-pill);
      background: var(--bg);
      border: 1px solid var(--border);
      font-size: 11px;
      font-weight: 700;
      color: var(--text-muted);
    }
    .cp__go {
      display: inline-flex;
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

  networks(c: CountryChoice): string {
    return c.networks.map((n) => n.name).join(', ');
  }
}
