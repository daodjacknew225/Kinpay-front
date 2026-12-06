import { formatMoney } from '../../domain';
import type { LedgerTransactionDto, LedgerTransactionType } from '../../domain';
import type { BadgeVariant } from '../../shared/ui/badge.component';

export const LEDGER_TYPE_VARIANTS: Record<LedgerTransactionType, BadgeVariant> = {
  AGENT_FUNDING: 'info',
  ADJUSTMENT: 'warning',
  REVERSAL: 'neutral',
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
