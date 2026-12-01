import { formatDateTime, formatRelative } from '../../domain';
import type { AdminDto, AdminStatus } from '../../domain';
import type { BadgeVariant } from '../../shared/ui/badge.component';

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

/** Validité du lien d'invitation : « Lien valable jusqu'au 03/12/2026 10:42 » ou « Lien expiré ». */
export function invitationLabel(admin: AdminDto, now: Date = new Date()): string | null {
  if (admin.status !== 'INVITED') return null;
  const expires = admin.invitationExpiresAt ? new Date(admin.invitationExpiresAt) : null;
  if (!expires || expires <= now) return 'Lien expiré';
  return `Lien valable jusqu'au ${formatDateTime(expires)}`;
}

export function invitationExpired(admin: AdminDto, now: Date = new Date()): boolean {
  return invitationLabel(admin, now) === 'Lien expiré';
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase('fr') + text.slice(1);
}
