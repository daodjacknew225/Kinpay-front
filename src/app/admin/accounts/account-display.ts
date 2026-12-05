import { ACCOUNT_TYPES } from '../../domain';
import type { AccountStatus, AccountType } from '../../domain';
import type { BadgeVariant } from '../../shared/ui/badge.component';
import type { IconName } from '../../shared/ui/icon.component';

/** Écran de la liste dans l'adresse : /admin/comptes?type=agents */
export const ACCOUNT_TYPE_SLUGS: Record<AccountType, string> = {
  CLIENT: 'clients',
  AGENT: 'agents',
  MERCHANT: 'marchands',
};

/**
 * Un écran par type de compte (entrées « Comptes clients », « Agents », « Marchands » du menu) :
 * chacun ne gère que ses comptes.
 */
export const ACCOUNT_SCREENS: Record<
  AccountType,
  { title: string; subtitle: string; icon: IconName; noun: string; create: string }
> = {
  CLIENT: {
    title: 'Comptes clients',
    subtitle: 'Gestion des comptes clients',
    icon: 'users',
    noun: 'client',
    create: 'Créer un client',
  },
  AGENT: {
    title: 'Agents',
    subtitle: 'Gestion des comptes agents',
    icon: 'user-cog',
    noun: 'agent',
    create: 'Créer un agent',
  },
  MERCHANT: {
    title: 'Marchands',
    subtitle: 'Gestion des comptes marchands',
    icon: 'store',
    noun: 'marchand',
    create: 'Créer un marchand',
  },
};

/** Textes de l'image d'un compte : photo du titulaire, ou logo d'un marchand (D40). */
export interface AccountImageTexts {
  logo: boolean;
  label: string;
  add: string;
  change: string;
  remove: string;
  of: string;
  none: string;
  uploaded: string;
  saved: string;
  removed: string;
  tooBig: string;
  notSaved: string;
}

const PHOTO_TEXTS: AccountImageTexts = {
  logo: false,
  label: 'Photo',
  add: 'Ajouter une photo',
  change: 'Changer la photo',
  remove: 'Retirer la photo',
  of: 'Photo de',
  none: 'Pas de photo',
  uploaded: 'Photo téléversée',
  saved: 'Photo enregistrée.',
  removed: 'Photo retirée.',
  tooBig: 'Photo trop lourde : 1 Mo au plus.',
  notSaved: "la photo n'a pas été enregistrée : ajoutez-la depuis la fiche.",
};

const LOGO_TEXTS: AccountImageTexts = {
  logo: true,
  label: 'Logo',
  add: 'Ajouter un logo',
  change: 'Changer le logo',
  remove: 'Retirer le logo',
  of: 'Logo de',
  none: 'Pas de logo',
  uploaded: 'Logo téléversé',
  saved: 'Logo enregistré.',
  removed: 'Logo retiré.',
  tooBig: 'Logo trop lourd : 1 Mo au plus.',
  notSaved: "le logo n'a pas été enregistré : ajoutez-le depuis la fiche.",
};

export function accountImageTexts(type: AccountType): AccountImageTexts {
  return type === 'MERCHANT' ? LOGO_TEXTS : PHOTO_TEXTS;
}

export function accountTypeFromSlug(slug: string | null): AccountType {
  return ACCOUNT_TYPES.find((t) => ACCOUNT_TYPE_SLUGS[t] === slug) ?? 'CLIENT';
}

export function accountStatusVariant(status: AccountStatus): BadgeVariant {
  return status === 'ACTIVE' ? 'success' : 'danger';
}

/** Badge du niveau KYC : « En attente » tant qu'un dossier attend une décision. */
export function kycBadge(a: { kycLevel: number; kycPending: boolean }): {
  variant: BadgeVariant;
  label: string;
} {
  if (a.kycPending) return { variant: 'warning', label: 'En attente' };
  const variant: BadgeVariant =
    a.kycLevel === 2 ? 'success' : a.kycLevel === 1 ? 'info' : 'neutral';
  return { variant, label: `Niveau ${a.kycLevel}` };
}
