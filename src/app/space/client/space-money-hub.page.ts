import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SpaceStore } from '../../core/space/space.store';
import { IconComponent } from '../../shared/ui/icon.component';
import type { IconName } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';

/** Rubrique de l'espace client : mobile money ou crypto money. */
export type MoneyHubKind = 'MOBILE_MONEY' | 'CRYPTO';

interface HubOption {
  /** Chemin relatif à l'accueil de l'espace ; absent = prévu (« Bientôt »). */
  path?: string;
  icon: IconName;
  title: string;
  text: string;
}

interface Hub {
  icon: IconName;
  title: string;
  subtitle: string;
  options: HubOption[];
}

const HUBS: Record<MoneyHubKind, Hub> = {
  MOBILE_MONEY: {
    icon: 'phone',
    title: 'Mobile money',
    subtitle: 'M-Pesa, Orange Money, Airtel Money et les réseaux des autres pays.',
    options: [
      {
        path: '/mobile-money/ajouter',
        icon: 'arrow-down',
        title: 'Ajouter de l’argent',
        text: 'Créditez votre portefeuille KinPay Cash depuis votre compte mobile money.',
      },
      {
        path: '/mobile-money/envoyer',
        icon: 'arrow-up',
        title: 'Envoyer de l’argent',
        text: 'Transférez de votre portefeuille KinPay Cash vers un numéro mobile money.',
      },
    ],
  },
  CRYPTO: {
    icon: 'bitcoin',
    title: 'Crypto money',
    subtitle: 'Payez en cryptomonnaie ; votre portefeuille en dollars est crédité.',
    options: [
      {
        path: '/crypto/ajouter',
        icon: 'arrow-down',
        title: 'Ajouter de l’argent',
        text: 'Rechargez votre portefeuille KinPay Cash en payant en cryptomonnaie.',
      },
      {
        path: '/crypto/envoyer',
        icon: 'arrow-up',
        title: 'Envoyer de l’argent',
        text: 'Envoyez des dollars de votre portefeuille en cryptomonnaie vers une adresse.',
      },
    ],
  },
};

/** Page d'une rubrique : deux grands choix, « Ajouter de l'argent » et « Envoyer de l'argent ». */
@Component({
  selector: 'kp-space-money-hub-page',
  imports: [RouterLink, IconComponent, PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header [icon]="hub.icon" [title]="hub.title" [subtitle]="hub.subtitle" />
    <div class="page-body">
      <ul class="hub" role="list">
        @for (o of hub.options; track o.title) {
          <li>
            @if (o.path) {
              <a class="hub__option" [routerLink]="home() + o.path" [attr.data-option]="o.path">
                <span class="hub__icon" aria-hidden="true"
                  ><kp-icon [name]="o.icon" [size]="24"
                /></span>
                <span class="hub__text">
                  <strong>{{ o.title }}</strong>
                  <span>{{ o.text }}</span>
                </span>
                <kp-icon name="chevron-right" [size]="20" />
              </a>
            } @else {
              <div class="hub__option is-soon" aria-disabled="true">
                <span class="hub__icon" aria-hidden="true"
                  ><kp-icon [name]="o.icon" [size]="24"
                /></span>
                <span class="hub__text">
                  <strong>{{ o.title }}</strong>
                  <span>{{ o.text }}</span>
                </span>
                <span class="hub__soon">Bientôt</span>
              </div>
            }
          </li>
        }
      </ul>
    </div>
  `,
  styles: `
    .hub {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 16px;
    }
    .hub li {
      display: flex;
    }
    .hub__option {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 22px 20px;
      color: var(--text);
      text-decoration: none;
      background: var(--surface);
      border: 1.5px solid var(--border);
      border-radius: 16px;
      transition:
        border-color 0.15s,
        box-shadow 0.15s;
    }
    a.hub__option:hover {
      border-color: var(--primary);
      box-shadow: 0 8px 24px rgba(11, 31, 68, 0.08);
    }
    a.hub__option:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .hub__option > kp-icon {
      display: inline-flex;
      color: var(--text-muted);
    }
    .hub__icon {
      flex: none;
      width: 52px;
      height: 52px;
      border-radius: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      background: linear-gradient(135deg, #2c6ae6 0%, var(--primary) 100%);
    }
    .hub__text {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      line-height: 1.4;
    }
    .hub__text strong {
      font-size: 16px;
    }
    .hub__text span {
      font-size: 13.5px;
      color: var(--text-muted);
    }
    .is-soon {
      opacity: 0.6;
    }
    .is-soon .hub__icon {
      background: var(--text-muted);
    }
    .hub__soon {
      flex: none;
      padding: 2px 10px;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border);
      background: var(--bg);
      font-size: 12px;
      font-weight: 700;
      color: var(--text-muted);
    }
  `,
})
export class SpaceMoneyHubPage {
  private readonly route = inject(ActivatedRoute);
  readonly home = inject(SpaceStore).home;
  readonly hub =
    HUBS[(this.route.snapshot.data?.['hub'] as MoneyHubKind | undefined) ?? 'MOBILE_MONEY'];
}
