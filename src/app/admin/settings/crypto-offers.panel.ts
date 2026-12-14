import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CURRENCY_LOGO_TYPES } from '../../domain';
import type { CryptoOfferCode, CryptoOfferDto, CryptoOffersSettingsDto } from '../../domain';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { CryptoCoinComponent } from '../../space/client/crypto-coin.ui';

/** Logo choisi pour une crypto (fichier déjà vérifié par la page). */
export interface CryptoLogoPick {
  asset: string;
  file: File;
}

/** Sens d'une paire : réception (« Recevoir ») ou envoi (« Envoyer »). */
export type CryptoOfferDirection = 'deposit' | 'withdrawal';

export interface CryptoOfferToggle {
  code: string;
  direction: CryptoOfferDirection;
  label: string;
  event: Event;
}

const DIRECTIONS: readonly { key: CryptoOfferDirection; label: string }[] = [
  { key: 'deposit', label: 'Recevoir' },
  { key: 'withdrawal', label: 'Envoyer' },
];

/**
 * Crypto money (D50) dans « Devises et taux » : une carte par paire crypto / réseau du compte
 * du partenaire (Fondeka, nom non affiché), avec deux interrupteurs : « Recevoir » et « Envoyer »
 * (fermé par défaut). Les données et l'enregistrement restent dans la page (affichage seul ici).
 */
@Component({
  selector: 'kp-crypto-offers',
  imports: [BadgeComponent, IconComponent, SpinnerComponent, CryptoCoinComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card co" aria-labelledby="section-crypto-offers">
      <div class="co__head">
        <span class="co__icon" aria-hidden="true"><kp-icon name="bitcoin" [size]="24" /></span>
        <div class="co__heading">
          <h2 class="co__title" id="section-crypto-offers">Crypto money</h2>
          <p class="co__summary" aria-live="polite">{{ summary() }}</p>
        </div>
      </div>

      <div class="co__logos" role="group" aria-labelledby="co-logos-title">
        <h3 class="co__logos-title" id="co-logos-title">Logos</h3>
        <ul class="co__logo-list" role="list">
          @for (a of assets(); track a.asset) {
            <li class="co__logo" [attr.data-logo]="a.asset">
              <kp-crypto-coin [asset]="a.asset" [logo]="a.logoUrl" [size]="40" />
              <span class="co__logo-name"
                ><strong>{{ a.asset }}</strong> <small>{{ a.name }}</small></span
              >
              @if (canEdit()) {
                <span class="co__logo-actions">
                  @if (logoBusy() === a.asset) {
                    <kp-spinner [size]="16" />
                  } @else {
                    <label class="co__logo-btn">
                      {{ a.logoUrl ? 'Changer' : 'Ajouter un logo' }}
                      <input
                        type="file"
                        class="visually-hidden"
                        [accept]="accept"
                        [attr.aria-label]="'Logo ' + a.asset"
                        (change)="pick(a.asset, $event)"
                      />
                    </label>
                    @if (a.logoUrl) {
                      <button
                        type="button"
                        class="co__logo-btn co__logo-btn--muted"
                        [attr.aria-label]="'Retirer le logo ' + a.asset"
                        (click)="logoRemoved.emit(a.asset)"
                      >
                        Retirer
                      </button>
                    }
                  }
                </span>
              }
            </li>
          }
        </ul>
        <p class="co__logos-hint">
          Un logo par crypto, commun à ses réseaux : PNG, JPEG, WebP ou SVG carré, 200 Ko au plus.
          Sans logo, une pastille colorée avec le code.
        </p>
      </div>

      <ul class="co__grid" role="list">
        @for (o of settings().catalogue; track o.code) {
          @let status = statusOf(o.code);
          <li class="co__card" [class.is-on]="status.on" [attr.data-crypto-card]="o.code">
            <div class="co__top">
              <kp-crypto-coin [asset]="o.asset" [logo]="o.logoUrl" [size]="40" />
              <kp-badge [variant]="status.on ? 'success' : 'neutral'">{{ status.label }}</kp-badge>
            </div>
            <strong class="co__name">{{ o.assetName }}</strong>
            <span class="co__network">Réseau {{ o.networkName }}</span>
            <div class="co__switches">
              @for (d of directions; track d.key) {
                <label class="co__switch" [class.is-locked]="!canEdit()">
                  <span class="co__switch-label">{{ d.label }}</span>
                  <span class="switch switch--inline">
                    <input
                      type="checkbox"
                      role="switch"
                      class="switch__input"
                      [attr.data-crypto-offer]="o.code"
                      [attr.data-direction]="d.key"
                      [checked]="isOpen(o.code, d.key)"
                      [disabled]="!canEdit() || saving() === o.code + '/' + d.key"
                      [attr.aria-label]="d.label + ' : ' + o.assetName + ' sur ' + o.networkName"
                      (change)="
                        toggled.emit({
                          code: o.code,
                          direction: d.key,
                          label: label(o),
                          event: $event,
                        })
                      "
                    />
                    <span class="switch__track" aria-hidden="true">
                      <span class="switch__thumb"></span>
                    </span>
                  </span>
                </label>
              }
            </div>
          </li>
        }
      </ul>

      <p class="co__note">
        <kp-icon name="alert" [size]="16" />
        <span
          >Recevoir : montant au choix en crypto, en dollars ou en francs (portefeuille USD ou CDF),
          10 $ minimum ou l’équivalent. Envoyer : en dollars, fermé tant que le partenaire de
          paiement n’ouvre pas les envois. Chaque sens ouvert ici doit aussi l’être chez le
          partenaire. Frais : grilles « Dépôt en crypto » et « Envoi de crypto », en plus des frais
          du partenaire payés par le client.</span
        >
      </p>
    </section>
  `,
  styles: `
    .co {
      display: flex;
      flex-direction: column;
      gap: 18px;
      border: 1.5px solid rgba(44, 106, 230, 0.25);
      background: linear-gradient(180deg, rgba(44, 106, 230, 0.06) 0%, var(--surface) 120px);
    }
    .co__head {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .co__icon {
      flex: none;
      width: 48px;
      height: 48px;
      border-radius: 14px;
      display: grid;
      place-items: center;
      color: #fff;
      background: linear-gradient(135deg, #f7931a 0%, #e06c00 100%);
    }
    .co__title {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0;
      font-size: 18px;
    }
    .co__summary {
      margin: 4px 0 0;
      color: var(--text-muted);
      font-size: 13.5px;
    }
    .co__grid {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 12px;
    }
    .co__card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      padding: 14px;
      border: 1.5px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      transition:
        border-color 0.15s,
        box-shadow 0.15s;
    }
    .co__card.is-on {
      border-color: #1e9e5a;
      box-shadow: 0 6px 18px rgba(30, 158, 90, 0.12);
    }
    .co__top {
      align-self: stretch;
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .co__logos {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 14px;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
    }
    .co__logos-title {
      margin: 0;
      font-size: 14px;
    }
    .co__logo-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
      gap: 10px;
    }
    .co__logo {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .co__logo-name {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      line-height: 1.3;
    }
    .co__logo-name small {
      color: var(--text-muted);
      font-size: 12.5px;
    }
    .co__logo-actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .co__logo-btn {
      display: inline-flex;
      align-items: center;
      min-height: 32px;
      padding: 0 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface);
      color: var(--primary);
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .co__logo-btn:focus-within,
    .co__logo-btn:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .co__logo-btn--muted {
      color: var(--text-muted);
    }
    .co__logos-hint {
      margin: 0;
      color: var(--text-muted);
      font-size: 12.5px;
    }
    .co__name {
      font-size: 15px;
    }
    .co__switches {
      align-self: stretch;
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 8px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }
    .co__switch {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 13.5px;
      cursor: pointer;
    }
    .co__switch.is-locked {
      cursor: default;
    }
    .co__switch-label {
      font-weight: 600;
    }
    .co__switch .switch--inline {
      margin-right: 0;
    }
    .co__network {
      margin-bottom: 6px;
      color: var(--text-muted);
      font-size: 13px;
    }
    .co__note {
      display: flex;
      gap: 8px;
      margin: 0;
      color: var(--text-muted);
      font-size: 13px;
    }
    .co__note kp-icon {
      flex: none;
      margin-top: 1px;
    }
  `,
})
export class CryptoOffersPanelComponent {
  readonly settings = input.required<CryptoOffersSettingsDto>();
  readonly canEdit = input(false);
  readonly saving = input<string | null>(null);
  readonly toggled = output<CryptoOfferToggle>();
  /** Crypto dont le logo est en cours d'envoi ou de retrait. */
  readonly logoBusy = input<string | null>(null);
  readonly logoPicked = output<CryptoLogoPick>();
  readonly logoRemoved = output<string>();
  readonly accept = CURRENCY_LOGO_TYPES.join(',');

  /** Une entrée par crypto du catalogue (logo commun à ses réseaux). */
  readonly assets = computed(() => {
    const seen = new Map<string, { asset: string; name: string; logoUrl: string | null }>();
    for (const o of this.settings().catalogue) {
      if (!seen.has(o.asset)) {
        seen.set(o.asset, {
          asset: o.asset,
          name: o.assetName.replace(/\s*\([^)]*\)$/, ''),
          logoUrl: o.logoUrl,
        });
      }
    }
    return [...seen.values()];
  });

  pick(asset: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.logoPicked.emit({ asset, file });
  }

  readonly directions = DIRECTIONS;

  readonly summary = computed(() => {
    const s = this.settings();
    const total = s.catalogue.length;
    const dep = s.offers.length;
    const wd = s.withdrawalOffers.length;
    if (dep === 0 && wd === 0) return `Aucune proposée aux clients · ${total} disponibles`;
    return `${total} paires · Recevoir : ${dep} ouverte${dep > 1 ? 's' : ''} · Envoyer : ${wd} ouverte${wd > 1 ? 's' : ''}`;
  });

  isOpen(code: string, direction: CryptoOfferDirection): boolean {
    const s = this.settings();
    return (direction === 'deposit' ? s.offers : s.withdrawalOffers).includes(
      code as CryptoOfferCode,
    );
  }

  statusOf(code: string): { on: boolean; label: string } {
    const dep = this.isOpen(code, 'deposit');
    const wd = this.isOpen(code, 'withdrawal');
    if (dep && wd) return { on: true, label: 'Recevoir et envoyer' };
    if (dep) return { on: true, label: 'Recevoir' };
    if (wd) return { on: true, label: 'Envoyer' };
    return { on: false, label: 'Non proposée' };
  }

  label(o: CryptoOfferDto): string {
    return `${o.asset} ${o.networkName}`;
  }
}
