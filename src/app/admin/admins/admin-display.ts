import { formatDateTime, formatRelative } from '../../domain';
import type { AdminDto, AdminStatus } from '../../domain';
import type { BadgeVariant } from '../../shared/ui/badge.component';

const EXPIRED = 'Invitation expirée';

/** Couleur du badge de statut d'un administrateur. */
export function adminStatusVariant(status: AdminStatus): BadgeVariant {
  return status === 'ACTIVE' ? 'success' : status === 'INVITED' ? 'warning' : 'neutral';
}

/** Colonne « Dernière activité » : « Actif il y a 5 min », « Jamais connecté », « Il y a 2 j » (invitation)… */
export function adminActivityLabel(admin: AdminDto, now: Date = new Date()): string {
  if (admin.status === 'INVITED') return capitalize(formatRelative(admin.createdAt, now));
  if (admin.status === 'DISABLED') return '—';
  return admin.lastActiveAt
    ? `Actif ${formatRelative(admin.lastActiveAt, now)}`
    : 'Jamais connecté';
}

/** Validité de l'invitation : « Valable jusqu'au 03/12/2026 10:42 » ou « Invitation expirée ». */
export function invitationLabel(admin: AdminDto, now: Date = new Date()): string | null {
  if (admin.status !== 'INVITED') return null;
  const expires = admin.invitationExpiresAt ? new Date(admin.invitationExpiresAt) : null;
  if (!expires || expires <= now) return EXPIRED;
  return `Valable jusqu'au ${formatDateTime(expires)}`;
}

export function invitationExpired(admin: AdminDto, now: Date = new Date()): boolean {
  return invitationLabel(admin, now) === EXPIRED;
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase('fr') + text.slice(1);
}
