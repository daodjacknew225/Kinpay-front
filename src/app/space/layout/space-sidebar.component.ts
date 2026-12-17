import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { SpaceStore } from '../../core/space/space.store';
import { IconComponent } from '../../shared/ui/icon.component';
import type { IconName } from '../../shared/ui/icon.component';
import { SPACE_LABELS } from '../space-display';

interface SpaceNavLink {
  /** Chemin relatif à l'accueil de l'espace ('' = accueil). */
  path: string;
  label: string;
  icon: IconName;
}

const CLIENT_LINKS: SpaceNavLink[] = [
  { path: '', label: 'Accueil', icon: 'home' },
  { path: '/ajouter', label: 'Ajouter de l’argent', icon: 'plus' },
  { path: '/envoyer', label: 'Envoyer', icon: 'send' },
  { path: '/mobile-money', label: 'Mobile money', icon: 'phone' },
  { path: '/crypto', label: 'Crypto money', icon: 'bitcoin' },
  { path: '/cartes', label: 'Mes cartes', icon: 'card' },
  { path: '/recevoir', label: 'Recevoir', icon: 'qr' },
  { path: '/destinataires', label: 'Mes destinataires', icon: 'users' },
  { path: '/historique', label: 'Historique', icon: 'list' },
  { path: '/profil', label: 'Profil', icon: 'user' },
];

/**
 * Fonctionnalités prévues pour le client (lots C2, C3 et partenaires, D44) : affichées grisées,
 * non cliquables, avec la mention « Bientôt ».
 */
export const CLIENT_SOON: { label: string; title: string; icon: IconName }[] = [
  { label: 'Changer', title: 'Changer de devise', icon: 'swap' },
  { label: 'Payer', title: 'Payer un marchand', icon: 'store' },
  { label: 'Demander', title: 'Demander de l’argent', icon: 'arrow-down' },
  { label: 'Retrait agent', title: 'Retrait chez un agent avec un code', icon: 'coins' },
  { label: 'Factures', title: 'Factures et recharges', icon: 'file' },
  { label: 'Cartes cadeaux', title: 'Cartes cadeaux', icon: 'card' },
  { label: 'Parrainage', title: 'Parrainage', icon: 'user-plus' },
];

const OTHER_LINKS: SpaceNavLink[] = [
  { path: '', label: 'Accueil', icon: 'home' },
  { path: '/historique', label: 'Historique', icon: 'list' },
  { path: '/profil', label: 'Profil', icon: 'user' },
];

/**
 * Menu latéral des espaces (D44) : même présentation que celui de la console (styles partagés),
 * avec les écrans de l'espace du titulaire, puis (client) les fonctionnalités à venir, grisées.
 */
@Component({
  selector: 'kp-space-sidebar',
  imports: [RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../admin/layout/admin-sidebar.component.scss',
  styles: `
    .sidebar__heading {
      margin: 18px 12px 6px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: rgba(201, 211, 230, 0.55);
    }
    .is-soon .sidebar__label {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    // Écran peu haut : l'encart décoratif laisse la place au menu
    @media (max-height: 900px) {
      .sidebar__promo {
        display: none;
      }
    }
  `,
  template: `
    <nav class="sidebar" aria-label="Menu de l’espace">
      <div class="sidebar__brand">
        <div class="sidebar__logo" aria-hidden="true">K</div>
        <div class="sidebar__brand-text">
          <span class="sidebar__name">KinPay Cash</span>
          <span class="sidebar__tagline">{{ label() }}</span>
        </div>
      </div>

      <ul class="sidebar__list">
        @for (link of links(); track link.path) {
          <li>
            <a
              class="sidebar__link"
              [routerLink]="home() + link.path"
              routerLinkActive="is-active"
              ariaCurrentWhenActive="page"
              [routerLinkActiveOptions]="{ exact: link.path === '' }"
            >
              <kp-icon class="sidebar__icon" [name]="link.icon" [size]="20" />
              <span class="sidebar__label">{{ link.label }}</span>
            </a>
          </li>
        }
      </ul>

      @if (soon().length) {
        <p class="sidebar__heading" id="space-soon">Bientôt disponible</p>
        <ul class="sidebar__list" aria-labelledby="space-soon">
          @for (item of soon(); track item.label) {
            <li>
              <span class="sidebar__link is-soon" aria-disabled="true" [title]="item.title">
                <kp-icon class="sidebar__icon" [name]="item.icon" [size]="20" />
                <span class="sidebar__label">{{ item.label }}</span>
                <span class="sidebar__soon">Bientôt</span>
              </span>
            </li>
          }
        </ul>
      }

      <!-- Encart décoratif, comme dans la console -->
      <div class="sidebar__promo" aria-hidden="true">
        <span class="sidebar__promo-card">
          <span class="sidebar__promo-chip"></span>
          <kp-icon class="sidebar__promo-waves" name="nfc" [size]="16" />
          <span class="sidebar__promo-brand">KinPay</span>
        </span>
        <strong class="sidebar__promo-title">KinPay Cash</strong>
        <span class="sidebar__promo-text">Votre argent vous accompagne partout</span>
      </div>
    </nav>
  `,
})
export class SpaceSidebarComponent {
  private readonly store = inject(SpaceStore);

  readonly home = this.store.home;
  readonly label = computed(() => {
    const me = this.store.me();
    return me ? SPACE_LABELS[me.type] : '';
  });
  readonly soon = computed(() => (this.store.me()?.type === 'CLIENT' ? CLIENT_SOON : []));
  readonly links = computed(() =>
    this.store.me()?.type === 'CLIENT' ? CLIENT_LINKS : OTHER_LINKS,
  );
}
