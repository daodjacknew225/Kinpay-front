import {
  LEDGER_CHANNEL_LABELS,
  LEDGER_TRANSACTION_TYPE_LABELS,
  MOBILE_MONEY_OPERATOR_LABELS,
  formatMoney,
} from '../domain';
import type { AccountType, SpaceTransactionDto } from '../domain';

/** Nom de chaque espace (D43). */
export const SPACE_LABELS: Record<AccountType, string> = {
  CLIENT: 'Espace client',
  AGENT: 'Espace agent',
  MERCHANT: 'Espace marchand',
};

/** Montant au format de la devise : « 150 000 FC », « 12,5 $ ». */
export function spaceMoney(value: string, currency: string, symbol?: string): string {
  return formatMoney(value, currency, symbol, 8);
}

/** Effet sur le portefeuille du titulaire : « + 19 800 FC », « − 20 200 FC ». */
export function signedNet(t: Pick<SpaceTransactionDto, 'net' | 'currency' | 'direction'>): string {
  const money = spaceMoney(t.net, t.currency);
  if (t.direction === 'CREDIT') return `+ ${money}`;
  if (t.direction === 'DEBIT') return `− ${money}`;
  return money;
}

/** Libellé de l'opération vu par le titulaire (un agent voit le dépôt d'un client qu'il a servi). */
export function spaceTitle(t: SpaceTransactionDto, viewer: AccountType): string {
  if (viewer === 'AGENT' && t.counterpart && (t.type === 'DEPOSIT' || t.type === 'WITHDRAWAL')) {
    return t.type === 'DEPOSIT' ? 'Dépôt d’un client' : 'Retrait d’un client';
  }
  if (t.type === 'AGENT_FUNDING') return 'Approvisionnement';
  if (t.type === 'AGENT_DEFUNDING') return 'Remise de liquide à KinPay';
  if (t.type === 'REVERSAL') return 'Annulation';
  if (t.type === 'TRANSFER') return t.direction === 'CREDIT' ? 'Argent reçu' : 'Envoi';
  return LEDGER_TRANSACTION_TYPE_LABELS[t.type];
}

/** Ligne de précision : agent, client servi ou opérateur mobile money. */
export function spaceNote(t: SpaceTransactionDto, viewer: AccountType): string | null {
  if (t.reverses) return `Annule l’opération ${t.reverses}`;
  if (t.type === 'TRANSFER' && t.counterpart) {
    return t.direction === 'CREDIT' ? `De ${t.counterpart}` : `À ${t.counterpart}`;
  }
  if (t.channel === 'AGENT' && t.counterpart) {
    return viewer === 'AGENT' ? t.counterpart : `Chez l’agent ${t.counterpart}`;
  }
  if (t.channel === 'MOBILE_MONEY') {
    return t.operator
      ? `Mobile money · ${MOBILE_MONEY_OPERATOR_LABELS[t.operator]}`
      : 'Mobile money';
  }
  if (t.channel === 'CARD' || t.channel === 'CRYPTO') return LEDGER_CHANNEL_LABELS[t.channel];
  return null;
}

/** Intitulé de l'autre partie dans le détail : agent, client servi, destinataire ou expéditeur. */
export function counterpartLabel(t: SpaceTransactionDto, viewer: AccountType): string {
  if (t.type === 'TRANSFER') return t.direction === 'CREDIT' ? 'Expéditeur' : 'Destinataire';
  if (t.channel === null) return 'Autre client';
  return viewer === 'AGENT' ? 'Client' : 'Agent';
}
