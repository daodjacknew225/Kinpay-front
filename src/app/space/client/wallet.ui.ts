import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CurrencyLogoComponent } from '../../shared/ui/currency-logo.component';
import { IconComponent } from '../../shared/ui/icon.component';

/** Portefeuille proposé : devise, nom, symbole et solde affiché (null = pas encore ouvert). */
export interface WalletChoice {
  code: string;
  name: string;
  symbol: string;
  balance: string | null;
}

/** Choix du portefeuille crédité ou débité : un cadre par portefeuille, logo et solde. */
@Component({
  selector: 'kp-wallet-picker',
  imports: [CurrencyLogoComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wp-grid" role="group" [attr.aria-labelledby]="labelledBy()">
      @for (w of options(); track w.code) {
        <button
          type="button"
          class="wp"
          [class.is-selected]="selected() === w.code"
          [attr.data-wallet]="w.code"
          [attr.aria-pressed]="selected() === w.code"
          (click)="selectedChange.emit(w.code)"
        >
          <kp-currency-logo [symbol]="w.symbol" [size]="38" />
          <span class="wp__text">
            <strong>{{ w.name }}</strong>
            <small>{{
              w.balance === null ? 'Nouveau portefeuille' : 'Solde : ' + w.balance
            }}</small>
          </span>
          <span class="wp__radio" aria-hidden="true">
            @if (selected() === w.code) {
              <kp-icon name="check" [size]="12" [stroke]="3" />
            }
          </span>
        </button>
      }
    </div>
  `,
  styles: `
    .wp-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 10px;
    }
    .wp {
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
    .wp:hover {
      border-color: var(--primary);
    }
    .wp:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .wp.is-selected {
      border-color: var(--primary);
      background: var(--primary-soft);
      box-shadow: 0 0 0 1px var(--primary);
    }
    .wp__text {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      line-height: 1.3;
    }
    .wp__text strong {
      font-size: 14px;
    }
    .wp__text small {
      font-size: 12px;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    .wp__radio {
      flex: none;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1.5px solid var(--border);
      color: #ffffff;
    }
    .is-selected .wp__radio {
      border-color: var(--primary);
      background: var(--primary);
    }
  `,
})
export class WalletPickerComponent {
  readonly options = input.required<readonly WalletChoice[]>();
  readonly selected = input.required<string>();
  readonly labelledBy = input<string | null>(null);
  readonly selectedChange = output<string>();
}
