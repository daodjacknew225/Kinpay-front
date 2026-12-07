import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { formatPhone } from '../../domain';
import { SpaceStore } from '../../core/space/space.store';
import { IconComponent } from '../../shared/ui/icon.component';
import { SPACE_LABELS } from '../space-display';

/**
 * Gabarit des espaces client, agent et marchand (D43) : bandeau bleu nuit (marque, espace, titulaire,
 * déconnexion), onglets Accueil / Historique / Profil, contenu centré. Pensé d'abord pour le téléphone.
 */
@Component({
  selector: 'kp-space-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="sp-top">
      <div class="sp-top__inner">
        <a class="sp-brand" [routerLink]="home()">
          <span class="sp-brand__logo" aria-hidden="true">K</span>
          <span class="sp-brand__name">KinPay Cash</span>
          <span class="sp-brand__tag">{{ label() }}</span>
        </a>
        <div class="sp-user">
          <span class="sp-user__who">
            <strong>{{ me()?.displayName }}</strong>
            <span>{{ phone() }}</span>
          </span>
          <button type="button" class="sp-user__logout" (click)="logout()">
            <kp-icon name="logout" [size]="18" />
            <span>Se déconnecter</span>
          </button>
        </div>
      </div>
      <nav class="sp-nav" aria-label="Menu de l’espace">
        <a
          [routerLink]="home()"
          routerLinkActive="sp-nav__link--active"
          [routerLinkActiveOptions]="{ exact: true }"
          class="sp-nav__link"
          ><kp-icon name="home" [size]="18" />Accueil</a
        >
        @if (isClient()) {
          <a
            [routerLink]="home() + '/envoyer'"
            routerLinkActive="sp-nav__link--active"
            class="sp-nav__link"
            ><kp-icon name="send" [size]="18" />Envoyer</a
          >
          <a
            [routerLink]="home() + '/recevoir'"
            routerLinkActive="sp-nav__link--active"
            class="sp-nav__link"
            ><kp-icon name="qr" [size]="18" />Recevoir</a
          >
        }
        <a
          [routerLink]="home() + '/historique'"
          routerLinkActive="sp-nav__link--active"
          class="sp-nav__link"
          ><kp-icon name="list" [size]="18" />Historique</a
        >
        <a
          [routerLink]="home() + '/profil'"
          routerLinkActive="sp-nav__link--active"
          class="sp-nav__link"
          ><kp-icon name="user" [size]="18" />Profil</a
        >
      </nav>
    </header>
    <main class="sp-main">
      <router-outlet />
    </main>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100vh;
      background: var(--bg);
    }
    .sp-top {
      color: #ffffff;
      background:
        radial-gradient(60% 120% at 0% 0%, rgba(29, 91, 214, 0.35) 0%, transparent 60%),
        linear-gradient(180deg, #0d2350 0%, var(--navy) 100%);
    }
    .sp-top__inner,
    .sp-nav {
      max-width: 960px;
      margin: 0 auto;
      padding: 0 20px;
    }
    .sp-top__inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding-top: 16px;
      padding-bottom: 12px;
      flex-wrap: wrap;
    }
    .sp-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      color: inherit;
      text-decoration: none;
    }
    .sp-brand__logo {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 18px;
      background: linear-gradient(135deg, #3b7bf0 0%, var(--primary) 55%, #1747a8 100%);
    }
    .sp-brand__name {
      font-weight: 700;
      font-size: 18px;
    }
    .sp-brand__tag {
      font-size: 11px;
      font-weight: 600;
      color: #bcd0f7;
      background: rgba(29, 91, 214, 0.25);
      border: 1px solid rgba(120, 160, 240, 0.35);
      border-radius: 999px;
      padding: 2px 8px;
    }
    .sp-user {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .sp-user__who {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      font-size: 13px;
      line-height: 1.3;
      color: var(--navy-text);
    }
    .sp-user__who strong {
      color: #ffffff;
      font-size: 14px;
    }
    .sp-user__logout {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      background: rgba(255, 255, 255, 0.06);
      color: #ffffff;
      border-radius: 10px;
      padding: 8px 12px;
      font: inherit;
      font-size: 13px;
      cursor: pointer;
    }
    .sp-user__logout:hover {
      background: rgba(255, 255, 255, 0.12);
    }
    .sp-nav {
      display: flex;
      gap: 4px;
      overflow-x: auto;
    }
    .sp-nav__link {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      color: var(--navy-text);
      text-decoration: none;
      font-size: 14px;
      font-weight: 600;
      border-bottom: 3px solid transparent;
      white-space: nowrap;
    }
    .sp-nav__link:hover {
      color: #ffffff;
    }
    .sp-nav__link--active {
      color: #ffffff;
      border-bottom-color: #3b7bf0;
    }
    .sp-main {
      max-width: 960px;
      margin: 0 auto;
      padding: 24px 20px 48px;
    }
    @media (max-width: 640px) {
      .sp-user__who {
        display: none;
      }
      .sp-user__logout span {
        display: none;
      }
      .sp-main {
        padding: 16px 12px 40px;
      }
      /* Cinq onglets pour un client : sans icônes, ils tiennent sur un téléphone */
      .sp-nav {
        padding: 0 8px;
        gap: 0;
      }
      .sp-nav__link {
        padding: 10px 8px;
        font-size: 13.5px;
      }
      .sp-nav__link kp-icon {
        display: none;
      }
    }
  `,
})
export class SpaceLayoutComponent {
  private readonly store = inject(SpaceStore);

  readonly me = this.store.me;
  readonly home = this.store.home;
  readonly isClient = computed(() => this.me()?.type === 'CLIENT');
  readonly label = computed(() => {
    const me = this.me();
    return me ? SPACE_LABELS[me.type] : '';
  });
  readonly phone = computed(() => {
    const me = this.me();
    return me ? formatPhone(me.phone) : '';
  });

  logout(): Promise<void> {
    return this.store.logout();
  }
}
