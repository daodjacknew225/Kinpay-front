import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CryptoOfferDto } from '../../domain';
import { IconComponent } from '../../shared/ui/icon.component';
import { CryptoCoinComponent, cryptoShortName, cryptoSlug } from './crypto-coin.ui';

export interface CryptoActionsData {
  offer: CryptoOfferDto;
  /** Accueil de l'espace (ex. /client). */
  home: string;
}

/** Opérations possibles sur une paire crypto / réseau (D50). */
export const CRYPTO_OPERATIONS = [
  {
    path: '/ajouter',
    icon: 'arrow-down' as const,
    title: 'Ajouter de l’argent',
    text: (asset: string) => `Payez en ${asset} : votre portefeuille en dollars est crédité.`,
  },
  {
    path: '/envoyer',
    icon: 'arrow-up' as const,
    title: 'Envoyer',
    text: (asset: string) =>
      `Envoyez des dollars de votre portefeuille en ${asset} vers une adresse.`,
  },
];

/**
 * Panneau latéral droit de la rubrique Crypto money : la paire choisie et ses opérations
 * (« Ajouter de l'argent », « Envoyer »). Un choix ferme le panneau et ouvre le formulaire.
 */
@Component({
  selector: 'kp-crypto-actions-drawer',
  imports: [RouterLink, IconComponent, CryptoCoinComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="dr__head">
      <kp-crypto-coin [asset]="o.asset" [size]="52" />
      <div class="dr__titles">
        <h2 class="dr__title" id="crypto-actions-title">{{ name }} · {{ o.asset }}</h2>
        <span class="dr__network">Réseau {{ o.networkName }}</span>
      </div>
      <button type="button" class="dr__close" aria-label="Fermer le panneau" (click)="close()">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </header>

    <div class="dr__body">
      <p class="dr__lead">Que voulez-vous faire ?</p>
      <ul class="dr__ops" role="list">
        @for (op of operations; track op.path) {
          <li>
            <a
              class="dr__op"
              [routerLink]="base + op.path"
              [attr.data-option]="op.path"
              (click)="close()"
            >
              <span class="dr__op-icon" aria-hidden="true"
                ><kp-icon [name]="op.icon" [size]="22"
              /></span>
              <span class="dr__op-text">
                <strong>{{ op.title }}</strong>
                <span>{{ op.text(o.asset) }}</span>
              </span>
              <kp-icon name="chevron-right" [size]="20" />
            </a>
          </li>
        }
      </ul>

      <p class="dr__warn" role="note">
        <kp-icon name="alert" [size]="18" />
        <span
          >Uniquement du <strong>{{ o.asset }}</strong> sur le réseau
          <strong>{{ o.networkName }}</strong> : une autre crypto ou un autre réseau serait
          perdu.</span
        >
      </p>
      <p class="dr__note">
        Les montants sont en dollars, sur votre portefeuille USD. Adresse {{ o.networkName }} :
        {{ o.addressHint }}.
      </p>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .dr__head {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 20px 20px 18px;
      border-bottom: 1px solid var(--border);
    }
    .dr__titles {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .dr__title {
      margin: 0;
      font-size: 18px;
    }
    .dr__network {
      color: var(--text-muted);
      font-size: 13.5px;
    }
    .dr__close {
      flex: none;
      width: 40px;
      height: 40px;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
    }
    .dr__close:hover {
      background: var(--bg);
      color: var(--text);
    }
    .dr__close:focus-visible,
    .dr__op:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .dr__body {
      flex: 1;
      overflow-y: auto;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .dr__lead {
      margin: 0;
      font-weight: 700;
    }
    .dr__ops {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .dr__op {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 16px;
      color: var(--text);
      text-decoration: none;
      border: 1.5px solid var(--border);
      border-radius: 14px;
      transition:
        border-color 0.15s,
        box-shadow 0.15s;
    }
    .dr__op:hover {
      border-color: var(--primary);
      box-shadow: 0 8px 24px rgba(11, 31, 68, 0.08);
    }
    .dr__op > kp-icon {
      display: inline-flex;
      color: var(--text-muted);
    }
    .dr__op-icon {
      flex: none;
      width: 46px;
      height: 46px;
      border-radius: 12px;
      display: grid;
      place-items: center;
      color: #fff;
      background: linear-gradient(135deg, #2c6ae6 0%, var(--primary) 100%);
    }
    .dr__op-text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 3px;
      line-height: 1.4;
    }
    .dr__op-text strong {
      font-size: 15.5px;
    }
    .dr__op-text span {
      font-size: 13px;
      color: var(--text-muted);
    }
    .dr__warn {
      display: flex;
      gap: 8px;
      margin: 0;
      padding: 12px;
      border-radius: 12px;
      background: var(--warning-bg);
      font-size: 13px;
    }
    .dr__warn kp-icon {
      flex: none;
      color: #a36a00;
    }
    .dr__note {
      margin: 0;
      color: var(--text-muted);
      font-size: 13px;
    }
  `,
})
export class CryptoActionsDrawer {
  private readonly ref = inject(DialogRef);
  private readonly data = inject<CryptoActionsData>(DIALOG_DATA);
  readonly o = this.data.offer;
  readonly name = cryptoShortName(this.o.assetName);
  readonly base = `${this.data.home}/crypto/${cryptoSlug(this.o)}`;
  readonly operations = CRYPTO_OPERATIONS;

  close(): void {
    this.ref.close();
  }
}
