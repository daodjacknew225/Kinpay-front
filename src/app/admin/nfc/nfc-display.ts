import { NFC_CHIP_ACTIONS, NFC_CHIP_ACTION_KEYS, normalizeNfcUid } from '../../domain';
import type { NfcChipAction, NfcChipStatus, NfcTransactionStatus } from '../../domain';
import type { BadgeVariant } from '../../shared/ui/badge.component';

export const NFC_STATUS_VARIANTS: Record<NfcChipStatus, BadgeVariant> = {
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  BLOCKED: 'danger',
  DEACTIVATED: 'neutral',
};

export const NFC_TRANSACTION_VARIANTS: Record<NfcTransactionStatus, BadgeVariant> = {
  SUCCEEDED: 'success',
  FAILED: 'danger',
  CANCELLED: 'neutral',
};

/** Changements de statut possibles pour une puce dans cet état (D34). */
export function chipActions(status: NfcChipStatus): NfcChipAction[] {
  return NFC_CHIP_ACTION_KEYS.filter((a) =>
    (NFC_CHIP_ACTIONS[a].from as readonly string[]).includes(status),
  );
}

const UID_PATTERN = /^([0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/;

/** Message d'erreur d'un identifiant saisi, ou null s'il est valide. */
export function nfcUidError(text: string): string | null {
  const uid = normalizeNfcUid(text);
  if (!uid) return 'L’identifiant NFC est obligatoire.';
  if (!/^[0-9A-F]+$/.test(uid)) return 'Caractères hexadécimaux seulement (0 à 9, A à F).';
  if (!UID_PATTERN.test(uid)) return '8, 14 ou 20 caractères (puce de 4, 7 ou 10 octets).';
  return null;
}
