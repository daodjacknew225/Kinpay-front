import type { Screen } from '../../domain';
import type { IconName } from '../../shared/ui/icon.component';

/** Lien vers un écran de la console. */
export interface AdminNavLink {
  kind: 'link';
  label: string;
  path: string;
  /** Paramètres d'adresse (?type= des écrans Comptes clients, Agents, Marchands). */
  query?: Record<string, string>;
  /** Actif aussi quand l'adresse n'a aucun de ces paramètres (écran par défaut). */
  defaultTab?: boolean;
  icon: IconName;
  /** Écran dont la permission « Voir » est nécessaire (au moins un). */
  screens: Screen[];
  badge?: 'kycPending';
}

/** Écran prévu mais pas encore fait : grisé, non cliquable, mention « Bientôt ». */
export interface AdminNavSoon {
  kind: 'soon';
  label: string;
  icon: IconName;
}

/** Entrée qui se déplie (Paramètres). */
export interface AdminNavGroup {
  kind: 'group';
  label: string;
  icon: IconName;
  children: AdminNavLink[];
}

export type AdminNavEntry = AdminNavLink | AdminNavSoon | AdminNavGroup;

/**
 * Menu latéral de la console (D39, maquette « menu » du porteur du projet, 05/12/2026) : liste
 * sans titres de section ; écrans de phase 2 grisés « Bientôt » ; Paramètres se déplie.
 */
export const ADMIN_NAV: AdminNavEntry[] = [
  { kind: 'link', label: 'Tableau de bord', path: '/admin', icon: 'home', screens: ['DASHBOARD'] },
  {
    kind: 'link',
    label: 'Comptes clients',
    path: '/admin/comptes',
    query: { type: 'clients' },
    defaultTab: true,
    icon: 'users',
    screens: ['ACCOUNTS'],
  },
  {
    kind: 'link',
    label: 'Agents',
    path: '/admin/comptes',
    query: { type: 'agents' },
    icon: 'user-cog',
    screens: ['ACCOUNTS'],
  },
  {
    kind: 'link',
    label: 'Marchands',
    path: '/admin/comptes',
    query: { type: 'marchands' },
    icon: 'store',
    screens: ['ACCOUNTS'],
  },
  { kind: 'link', label: 'Puce NFC', path: '/admin/nfc', icon: 'nfc', screens: ['NFC'] },
  {
    kind: 'link',
    label: 'Cartes virtuelles',
    path: '/admin/cartes',
    icon: 'card',
    screens: ['TRANSACTIONS'],
  },
  { kind: 'soon', label: 'Portefeuilles Crypto', icon: 'bitcoin' },
  {
    kind: 'link',
    label: 'Transactions',
    path: '/admin/transactions',
    icon: 'swap',
    screens: ['TRANSACTIONS'],
  },
  {
    kind: 'link',
    label: 'KYC / Vérification',
    path: '/admin/kyc',
    icon: 'shield-check',
    screens: ['KYC'],
    badge: 'kycPending',
  },
  { kind: 'soon', label: 'Rapports & Statistiques', icon: 'bars' },
  { kind: 'soon', label: 'Support', icon: 'headset' },
  { kind: 'soon', label: 'Contenu du site', icon: 'file' },
  {
    kind: 'group',
    label: 'Paramètres',
    icon: 'settings',
    children: [
      {
        kind: 'link',
        label: 'Devises et taux',
        path: '/admin/parametres',
        icon: 'coins',
        screens: ['CURRENCIES'],
      },
      {
        kind: 'link',
        label: 'Administrateurs',
        path: '/admin/administrateurs',
        icon: 'user-cog',
        screens: ['ADMINS'],
      },
      {
        kind: 'link',
        label: 'Rôles et permissions',
        path: '/admin/roles',
        icon: 'shield',
        screens: ['ROLES'],
      },
      {
        kind: 'link',
        label: "Journal d'audit",
        path: '/admin/audit',
        icon: 'list',
        screens: ['AUDIT'],
      },
    ],
  },
];

/** Tous les liens du menu, sous-menus compris, dans l'ordre d'affichage. */
export function adminNavLinks(): AdminNavLink[] {
  return ADMIN_NAV.flatMap((e) => (e.kind === 'link' ? [e] : e.kind === 'group' ? e.children : []));
}
