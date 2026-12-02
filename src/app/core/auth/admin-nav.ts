import type { Screen } from '../../domain';
import type { IconName } from '../../shared/ui/icon.component';

export interface AdminNavItem {
  label: string;
  path: string;
  icon: IconName;
  fragment?: string;
  /** Écran dont la permission « Voir » est nécessaire (au moins un). */
  screens: Screen[];
  badge?: 'kycPending';
  /** Pas de surbrillance automatique (lien vers une ancre d'un autre écran). */
  noActive?: boolean;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

/** Menu latéral de la console (maquettes design/*.dc.html, identique sur les 7 écrans admin). */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: 'Pilotage',
    items: [
      { label: 'Tableau de bord', path: '/admin', icon: 'dashboard', screens: ['DASHBOARD'] },
    ],
  },
  {
    label: 'Comptes',
    items: [
      {
        label: 'Clients, agents, marchands',
        path: '/admin/comptes',
        icon: 'users',
        screens: ['ACCOUNTS'],
      },
      {
        label: 'Validation KYC',
        path: '/admin/kyc',
        icon: 'id-card',
        screens: ['KYC'],
        badge: 'kycPending',
      },
    ],
  },
  {
    label: 'Paramètres',
    items: [
      {
        label: 'Devises, taux et frais',
        path: '/admin/parametres',
        icon: 'coins',
        screens: ['CURRENCIES', 'FEES'],
      },
      {
        label: 'Modules',
        path: '/admin/parametres',
        icon: 'toggles',
        fragment: 'modules',
        screens: ['MODULES'],
        noActive: true,
      },
    ],
  },
  {
    label: 'Administration',
    items: [
      {
        label: 'Administrateurs',
        path: '/admin/administrateurs',
        icon: 'user-cog',
        screens: ['ADMINS'],
      },
      { label: 'Rôles et permissions', path: '/admin/roles', icon: 'shield', screens: ['ROLES'] },
      { label: "Journal d'audit", path: '/admin/audit', icon: 'list', screens: ['AUDIT'] },
    ],
  },
  {
    label: 'Autres',
    items: [
      { label: 'Support', path: '/admin/support', icon: 'headset', screens: ['SUPPORT'] },
      { label: 'Contenu du site', path: '/admin/contenu', icon: 'file', screens: ['SITE_CONTENT'] },
    ],
  },
];
