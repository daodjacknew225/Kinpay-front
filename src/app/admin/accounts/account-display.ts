import { ACCOUNT_TYPES } from '../../domain';
import type { AccountStatus, AccountType } from '../../domain';
import type { BadgeVariant } from '../../shared/ui/badge.component';

/** Onglet dans l'adresse : /admin/comptes?type=agents */
export const ACCOUNT_TYPE_SLUGS: Record<AccountType, string> = {
  CLIENT: 'clients',
  AGENT: 'agents',
  MERCHANT: 'marchands',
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
