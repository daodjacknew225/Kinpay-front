import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PARTNER_METHOD_LABELS } from '../../domain';
import type { PartnerMethod } from '../../domain';
import { IconComponent } from '../../shared/ui/icon.component';
import type { IconName } from '../../shared/ui/icon.component';

/** Présentation des moyens de paiement : icône, réseaux acceptés, devise. */
export const METHOD_META: Record<PartnerMethod, { icon: IconName; hint: string; unit: string }> = {
  MOBILE_MONEY: { icon: 'phone', hint: 'M-Pesa, Orange Money, Airtel Money', unit: 'FC' },
  CARD: { icon: 'card', hint: 'Visa, Mastercard', unit: 'USD' },
  CRYPTO: { icon: 'bitcoin', hint: 'Stablecoins', unit: 'USD' },
};

/** Pastille colorée d'un moyen de paiement (décorative). */
@Component({
  selector: 'kp-payment-method-icon',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class]': '"pm-icon pm-icon--" + method()' },
  template: `<kp-icon [name]="icon()" [size]="22" />`,
  styles: `
    :host {
      flex: none;
      width: 42px;
      height: 42px;
      border-radius: 12px;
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
  readonly icon = computed(() => METHOD_META[this.method()].icon);
}

/** Choix du moyen de paiement en cartes (mobile money, carte bancaire, crypto). */
@Component({
  selector: 'kp-payment-method-picker',
  imports: [IconComponent, PaymentMethodIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pm-grid" role="group" [attr.aria-labelledby]="labelledBy()">
      @for (m of methods(); track m) {
        <button
          type="button"
          class="pm"
          [class.is-selected]="selected() === m"
          [attr.data-method]="m"
          [attr.aria-pressed]="selected() === m"
          (click)="selectedChange.emit(m)"
        >
          <kp-payment-method-icon [method]="m" />
          <span class="pm__text">
            <strong>{{ label(m) }}</strong>
            <small>{{ meta[m].hint }}</small>
          </span>
          <span class="pm__unit">{{ meta[m].unit }}</span>
          @if (selected() === m) {
            <span class="pm__check"><kp-icon name="check" [size]="12" [stroke]="3" /></span>
          }
        </button>
      }
    </div>
  `,
  styles: `
    .pm-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 12px;
    }
    .pm {
      position: relative;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px;
      text-align: left;
      font: inherit;
      color: var(--text);
      background: var(--surface);
      border: 1.5px solid var(--border);
      border-radius: 14px;
      cursor: pointer;
      transition:
        border-color 0.15s,
        box-shadow 0.15s,
        transform 0.15s;
    }
    .pm:hover {
      border-color: var(--primary);
      transform: translateY(-1px);
    }
    .pm:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .pm.is-selected {
      border-color: var(--primary);
      background: var(--primary-soft);
      box-shadow: 0 0 0 3px rgba(29, 91, 214, 0.12);
    }
    .pm__text {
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
      margin-left: auto;
      align-self: flex-start;
      padding: 2px 8px;
      border-radius: var(--radius-pill);
      background: var(--bg);
      border: 1px solid var(--border);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.02em;
      color: var(--text-muted);
    }
    .pm.is-selected .pm__unit {
      background: var(--surface);
    }
    .pm__check {
      position: absolute;
      top: -8px;
      right: -8px;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      background: var(--primary);
      box-shadow: 0 0 0 2px var(--surface);
    }
    @media (max-width: 640px) {
      .pm-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class PaymentMethodPickerComponent {
  readonly methods = input.required<readonly PartnerMethod[]>();
  readonly selected = input.required<PartnerMethod>();
  /** Identifiant du libellé du groupe (accessibilité). */
  readonly labelledBy = input<string | null>(null);
  readonly selectedChange = output<PartnerMethod>();
  readonly meta = METHOD_META;

  label(m: PartnerMethod): string {
    return PARTNER_METHOD_LABELS[m];
  }
}
