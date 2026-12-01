import type { Screen } from '../../domain';

export interface AdminNavItem {
  label: string;
  path: string;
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
    items: [{ label: 'Tableau de bord', path: '/admin', screens: ['DASHBOARD'] }],
  },
  {
    label: 'Comptes',
    items: [
      { label: 'Clients, agents, marchands', path: '/admin/comptes', screens: ['ACCOUNTS'] },
      { label: 'Validation KYC', path: '/admin/kyc', screens: ['KYC'], badge: 'kycPending' },
    ],
  },
  {
    label: 'Paramètres',
    items: [
      {
        label: 'Devises, taux et frais',
        path: '/admin/parametres',
        screens: ['CURRENCIES', 'FEES'],
      },
      {
        label: 'Modules',
        path: '/admin/parametres',
        fragment: 'modules',
        screens: ['MODULES'],
        noActive: true,
      },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Administrateurs', path: '/admin/administrateurs', screens: ['ADMINS'] },
      { label: 'Rôles et permissions', path: '/admin/roles', screens: ['ROLES'] },
      { label: "Journal d'audit", path: '/admin/audit', screens: ['AUDIT'] },
    ],
  },
  {
    label: 'Autres',
    items: [
      { label: 'Support', path: '/admin/support', screens: ['SUPPORT'] },
      { label: 'Contenu du site', path: '/admin/contenu', screens: ['SITE_CONTENT'] },
    ],
  },
];
