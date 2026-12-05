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
