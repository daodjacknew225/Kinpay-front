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
  { path: '/envoyer', label: 'Envoyer', icon: 'send' },
  { path: '/recevoir', label: 'Recevoir', icon: 'qr' },
  { path: '/destinataires', label: 'Mes destinataires', icon: 'users' },
  { path: '/historique', label: 'Historique', icon: 'list' },
  { path: '/profil', label: 'Profil', icon: 'user' },
];

const OTHER_LINKS: SpaceNavLink[] = [
  { path: '', label: 'Accueil', icon: 'home' },
  { path: '/historique', label: 'Historique', icon: 'list' },
  { path: '/profil', label: 'Profil', icon: 'user' },
];

/**
 * Menu latéral des espaces (D44) : même présentation que celui de la console (styles partagés),
 * avec les écrans de l'espace du titulaire.
 */
@Component({
  selector: 'kp-space-sidebar',
  imports: [RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../admin/layout/admin-sidebar.component.scss',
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
  readonly links = computed(() =>
    this.store.me()?.type === 'CLIENT' ? CLIENT_LINKS : OTHER_LINKS,
  );
}
