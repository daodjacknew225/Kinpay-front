import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { CryptoOfferCode, CryptoOfferDto, CryptoOffersSettingsDto } from '../../domain';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { IconComponent } from '../../shared/ui/icon.component';

export interface CryptoOfferToggle {
  code: string;
  label: string;
  event: Event;
}

/**
 * Crypto money (D50) dans « Devises et taux » : une carte par paire crypto / réseau du compte
 * Fondeka, avec son interrupteur « Proposée aux clients ». Les données et l'enregistrement restent
 * dans la page (affichage seul ici).
 */
@Component({
  selector: 'kp-crypto-offers',
  imports: [BadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card co" aria-labelledby="section-crypto-offers">
      <div class="co__head">
        <span class="co__icon" aria-hidden="true"><kp-icon name="bitcoin" [size]="24" /></span>
        <div class="co__heading">
          <h2 class="co__title" id="section-crypto-offers">
            Crypto money
            <kp-badge variant="info">Fondeka</kp-badge>
          </h2>
          <p class="co__summary" aria-live="polite">{{ summary() }}</p>
        </div>
      </div>

      <ul class="co__grid" role="list">
        @for (o of settings().catalogue; track o.code) {
          @let on = isOpen(o.code);
          <li class="co__card" [class.is-on]="on">
            <div class="co__top">
              <span class="co__coin" [attr.data-coin]="o.asset" aria-hidden="true">{{
                o.asset
              }}</span>
              <label class="switch switch--inline" [class.is-locked]="!canEdit()">
                <input
                  type="checkbox"
                  role="switch"
                  class="switch__input"
                  [attr.data-crypto-offer]="o.code"
                  [checked]="on"
                  [disabled]="!canEdit() || saving() === o.code"
                  [attr.aria-label]="o.assetName + ' sur ' + o.networkName + ' proposé'"
                  (change)="toggled.emit({ code: o.code, label: label(o), event: $event })"
                />
                <span class="switch__track" aria-hidden="true">
                  <span class="switch__thumb"></span>
                </span>
              </label>
            </div>
            <strong class="co__name">{{ o.assetName }}</strong>
            <span class="co__network">Réseau {{ o.networkName }}</span>
            <kp-badge [variant]="on ? 'success' : 'neutral'">{{
              on ? 'Proposée' : 'Non proposée'
            }}</kp-badge>
          </li>
        }
      </ul>

      <p class="co__note">
        <kp-icon name="alert" [size]="16" />
        <span
          >Ajout et envoi de crypto en dollars, portefeuille USD. Une paire proposée doit aussi être
          ouverte sur le compte Fondeka Business. Frais : grilles « Dépôt en crypto » et « Envoi de
          crypto », en plus des frais Fondeka payés par le client. Dépôt : 10 $ minimum.</span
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
    .co__coin {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      font-size: 11px;
      font-weight: 800;
      color: #fff;
      background: #26a17b;
    }
    .co__coin[data-coin='USDC'] {
      background: #2775ca;
    }
    .co__coin[data-coin='BTC'] {
      background: #f7931a;
    }
    .co__coin[data-coin='ETH'] {
      background: #627eea;
    }
    .co__coin[data-coin='BNB'] {
      color: #3a2a00;
      background: #f3ba2f;
    }
    .co__name {
      font-size: 15px;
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

  readonly summary = computed(() => {
    const n = this.settings().offers.length;
    const total = this.settings().catalogue.length;
    if (n === 0) return `Aucune proposée aux clients · ${total} disponibles chez Fondeka`;
    return `${n} proposée${n > 1 ? 's' : ''} aux clients sur ${total}`;
  });

  isOpen(code: string): boolean {
    return this.settings().offers.includes(code as CryptoOfferCode);
  }

  label(o: CryptoOfferDto): string {
    return `${o.asset} ${o.networkName}`;
  }
}
