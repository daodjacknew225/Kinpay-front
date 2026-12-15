import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { IconComponent } from '../../shared/ui/icon.component';

/**
 * Réseaux mobile money (D47) : vignette aux couleurs de l'opérateur, en attendant les logos
 * officiels. Un logo fourni dans public/operators/<marque>.svg et ajouté à LOGO_FILES remplace
 * la vignette.
 */

interface Brand {
  /** Texte de la vignette. */
  mark: string;
  bg: string;
  fg: string;
}

const BRANDS: Record<string, Brand> = {
  afrimoney: { mark: 'Afri', bg: '#6c2c91', fg: '#ffffff' },
  airtel: { mark: 'airtel', bg: '#e40000', fg: '#ffffff' },
  celtiis: { mark: 'Celtiis', bg: '#5b2a86', fg: '#ffffff' },
  freemoney: { mark: 'Free', bg: '#cd0d2d', fg: '#ffffff' },
  halopesa: { mark: 'Halo', bg: '#f37021', fg: '#ffffff' },
  mobicash: { mark: 'Mobi', bg: '#00843d', fg: '#ffffff' },
  moov: { mark: 'moov', bg: '#0067b1', fg: '#ffffff' },
  mpesa: { mark: 'M-Pesa', bg: '#00a650', fg: '#ffffff' },
  mtn: { mark: 'MTN', bg: '#ffcc00', fg: '#1a1a1a' },
  orange: { mark: 'orange', bg: '#ff7900', fg: '#ffffff' },
  tigo: { mark: 'tigo', bg: '#00377b', fg: '#ffffff' },
  tnm: { mark: 'TNM', bg: '#e3001b', fg: '#ffffff' },
  togocel: { mark: 'Togocel', bg: '#ffd200', fg: '#003a78' },
  vodafone: { mark: 'vodafone', bg: '#e60000', fg: '#ffffff' },
  wave: { mark: 'wave', bg: '#1dc8ff', fg: '#ffffff' },
  wizall: { mark: 'Wizall', bg: '#f15a24', fg: '#ffffff' },
  zamtel: { mark: 'Zamtel', bg: '#009a44', fg: '#ffffff' },
};

/** Marques dont le logo officiel est dans public/operators/ (aucune pour l'instant). */
const LOGO_FILES: readonly string[] = [];

/** Marque d'un réseau SasPay (orange_ci → orange) ou d'un opérateur de RDC (MPESA → mpesa). */
export function brandOf(code: string): string {
  const special: Record<string, string> = {
    vodacom_cd: 'mpesa',
    vodacom_cd_usd: 'mpesa',
    mobi_cash_ml: 'mobicash',
    MPESA: 'mpesa',
    ORANGE_MONEY: 'orange',
    AIRTEL_MONEY: 'airtel',
    AFRICELL_MONEY: 'afrimoney',
  };
  return special[code] ?? code.split('_')[0]!.toLowerCase();
}

/** Logo d'un réseau : fichier officiel s'il existe, sinon vignette aux couleurs de la marque. */
@Component({
  selector: 'kp-network-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.background]': 'file() ? "#ffffff" : brand().bg',
    '[style.color]': 'brand().fg',
    '[style.font-size.px]': 'fontSize()',
  },
  template: `
    @if (file(); as src) {
      <img [src]="src" alt="" />
    } @else {
      {{ brand().mark }}
    }
  `,
  styles: `
    :host {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      border-radius: 12px;
      font-weight: 800;
      letter-spacing: -0.02em;
      line-height: 1;
      text-align: center;
      box-shadow: inset 0 0 0 1px rgba(11, 31, 68, 0.08);
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
  `,
})
export class NetworkLogoComponent {
  /** Code du réseau SasPay ou de l'opérateur. */
  readonly code = input.required<string>();
  readonly size = input(44);
  readonly brand = computed<Brand>(() => {
    const key = brandOf(this.code());
    return BRANDS[key] ?? { mark: key.slice(0, 4), bg: '#e8eefc', fg: '#1a4fc4' };
  });
  readonly file = computed(() => {
    const key = brandOf(this.code());
    return LOGO_FILES.includes(key) ? `/operators/${key}.svg` : null;
  });
  /** Texte de la vignette ajusté à sa longueur. */
  readonly fontSize = computed(() => {
    const n = this.brand().mark.length;
    const s = this.size();
    return Math.round(n <= 3 ? s * 0.34 : n <= 5 ? s * 0.26 : s * 0.2);
  });
}

/** Réseau proposé : valeur envoyée (réseau SasPay ou opérateur de RDC) et nom affiché. */
export interface NetworkChoice {
  value: string;
  name: string;
}

/** Choix du réseau : un cadre par réseau, avec son logo (D47). */
@Component({
  selector: 'kp-network-picker',
  imports: [IconComponent, NetworkLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="np-grid" role="group" [attr.aria-labelledby]="labelledBy()">
      @for (n of options(); track n.value) {
        <button
          type="button"
          class="np"
          [class.is-selected]="selected() === n.value"
          [attr.data-network]="n.value"
          [attr.aria-pressed]="selected() === n.value"
          (click)="selectedChange.emit(n.value)"
        >
          <kp-network-logo [code]="n.value" />
          <span class="np__name">{{ n.name }}</span>
          @if (selected() === n.value) {
            <span class="np__check" aria-hidden="true"
              ><kp-icon name="check" [size]="12" [stroke]="3"
            /></span>
          }
        </button>
      }
    </div>
  `,
  styles: `
    .np-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
      gap: 10px;
    }
    .np {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 14px 10px 12px;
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
    .np:hover {
      border-color: var(--primary);
    }
    .np:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .np.is-selected {
      border-color: var(--primary);
      background: var(--primary-soft);
      box-shadow: 0 0 0 1px var(--primary);
    }
    .np__name {
      font-size: 13px;
      font-weight: 600;
      line-height: 1.25;
      text-align: center;
    }
    .np__check {
      position: absolute;
      top: 6px;
      right: 6px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      background: var(--primary);
    }
  `,
})
export class NetworkPickerComponent {
  readonly options = input.required<readonly NetworkChoice[]>();
  readonly selected = input.required<string>();
  readonly labelledBy = input<string | null>(null);
  readonly selectedChange = output<string>();
}
