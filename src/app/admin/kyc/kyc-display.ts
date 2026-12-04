import type { KycStatus } from '../../domain';
import type { BadgeVariant } from '../../shared/ui/badge.component';

/** Couleur du badge de statut d'un dossier KYC (écran KYC, fiche d'un compte). */
export const KYC_STATUS_VARIANTS: Record<KycStatus, BadgeVariant> = {
  PENDING: 'warning',
  INFO_REQUESTED: 'info',
  APPROVED: 'success',
  REJECTED: 'danger',
};
