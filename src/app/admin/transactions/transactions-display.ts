import { LEDGER_CHANNEL_LABELS, MOBILE_MONEY_OPERATOR_LABELS, formatMoney } from '../../domain';
import type { LedgerTransactionDto, LedgerTransactionType } from '../../domain';
import type { BadgeVariant } from '../../shared/ui/badge.component';

export const LEDGER_TYPE_VARIANTS: Record<LedgerTransactionType, BadgeVariant> = {
  DEPOSIT: 'success',
  WITHDRAWAL: 'danger',
  AGENT_FUNDING: 'info',
  AGENT_DEFUNDING: 'info',
  ADJUSTMENT: 'warning',
  REVERSAL: 'neutral',
  TRANSFER: 'info',
};

/** Montant au format de la devise : « 150 000 FC », « 12,5 $ » (8 décimales au plus). */
export function ledgerMoney(value: string, currency: string, symbol?: string): string {
  return formatMoney(value, currency, symbol, 8);
}

/** Montant vu du compte concerné : « + 150 000 FC » (crédit), « − 300 FC » (débit). */
export function signedAmount(t: Pick<LedgerTransactionDto, 'amount' | 'currency' | 'direction'>) {
  const money = ledgerMoney(t.amount, t.currency);
  if (t.direction === 'CREDIT') return `+ ${money}`;
  if (t.direction === 'DEBIT') return `− ${money}`;
  return money;
}

/** Montant signé d'une écriture : « + 150 000 FC », « − 150 000 FC ». */
export function signedEntry(amount: string, currency: string): string {
  const negative = amount.startsWith('-');
  const money = ledgerMoney(negative ? amount.slice(1) : amount, currency);
  return `${negative ? '−' : '+'} ${money}`;
}

/** Libellé de la référence externe selon l'opération. */
export function refLabel(t: Pick<LedgerTransactionDto, 'type' | 'channel'>): string {
  if (t.channel === 'MOBILE_MONEY') return 'Référence de l’opérateur';
  if (t.channel === 'CARD' || t.channel === 'CRYPTO') return 'Référence SasPay';
  if (t.type === 'AGENT_FUNDING') return 'Référence du versement';
  if (t.type === 'AGENT_DEFUNDING' || t.channel === 'AGENT') return 'Référence du reçu';
  return 'Référence';
}

/** Canal d'un dépôt ou d'un retrait (D42) : « Chez l’agent Mbala Joseph », « M-Pesa ». */
export function channelText(
  t: Pick<LedgerTransactionDto, 'channel' | 'agent' | 'operator'>,
): string | null {
  if (t.channel === 'AGENT') return `Chez l’agent ${t.agent?.displayName ?? '—'}`;
  if (t.channel === 'MOBILE_MONEY') {
    return t.operator
      ? `Mobile money · ${MOBILE_MONEY_OPERATOR_LABELS[t.operator]}`
      : 'Mobile money';
  }
  if (t.channel === 'CARD' || t.channel === 'CRYPTO') return LEDGER_CHANNEL_LABELS[t.channel];
  return null;
}

const shortRefLabel = (t: Pick<LedgerTransactionDto, 'type' | 'channel'>): string =>
  t.type === 'AGENT_FUNDING'
    ? 'Versement'
    : t.type === 'AGENT_DEFUNDING' || t.channel === 'AGENT'
      ? 'Reçu'
      : 'Réf.';

/** Ligne sous la référence dans les listes : canal, puis référence externe. */
export function transactionNote(t: LedgerTransactionDto): string | null {
  if (t.reversedBy) return 'Contre-passée';
  const parts = [
    t.recipient ? `Vers ${t.recipient.displayName}` : null,
    channelText(t),
    t.externalRef ? `${shortRefLabel(t)} ${t.externalRef}` : null,
  ].filter((p): p is string => !!p);
  return parts.length ? parts.join(' · ') : null;
}

/** Montant saisi : chiffres, une virgule ou un point, espaces ignorés. */
export function normalizeAmount(text: string): string {
  return text.replace(/\s/g, '').replace(',', '.');
}

/** Erreur d'un montant saisi pour une devise à `decimals` décimales, ou null s'il est valide. */
export function amountError(text: string, decimals: number): string | null {
  const v = normalizeAmount(text);
  if (!v) return 'Indiquez le montant.';
  const match = v.match(/^(\d{1,20})(?:\.(\d{1,8}))?$/);
  if (!match) return 'Montant invalide : chiffres uniquement, avec une virgule pour les décimales.';
  if (Number(v) <= 0) return 'Le montant doit être supérieur à zéro.';
  if ((match[2]?.length ?? 0) > decimals) {
    return decimals === 0
      ? 'Cette devise ne prend pas de décimales.'
      : `${decimals} décimales au plus pour cette devise.`;
  }
  return null;
}

/** Clé d'opération : une par ouverture de fenêtre, pour qu'un double envoi ne crée qu'une transaction. */
export function newOperationKey(): string {
  return crypto.randomUUID();
}
