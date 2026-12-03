import { formatNumber } from '../../domain';

/**
 * Saisie des montants, taux et pourcentages (fenêtres « Taux & Frais » et « Plafonds KYC »).
 * L'API échange des chaînes décimales (« 2850.5 ») ; l'écran affiche et accepte la virgule (« 2 850,5 »).
 * Une case vide vaut null : « à définir ». Les montants suivent les décimales de la devise
 * (2 pour CDF, 8 pour BTC ; D31).
 */

export type DecimalKind = 'amount' | 'percent' | 'rate';

const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;
const RATE = /^\d{1,20}(\.\d{1,8})?$/;

function amountPattern(decimals: number): RegExp {
  return decimals === 0 ? /^\d{1,20}$/ : new RegExp(`^\\d{1,20}(\\.\\d{1,${decimals}})?$`);
}

function message(kind: DecimalKind, decimals: number): string {
  if (kind === 'percent') return 'Entre 0 et 100, 2 décimales au plus.';
  if (kind === 'rate') return 'Nombre positif, 8 décimales au plus.';
  return decimals === 0
    ? 'Nombre entier positif.'
    : `Nombre positif, ${decimals} décimale${decimals > 1 ? 's' : ''} au plus.`;
}

/** Valeur de l'API → texte de la case : « 2850.5 » → « 2850,5 » ; null → « ». */
export function toInput(value: string | null): string {
  return value === null ? '' : value.replace('.', ',');
}

/** Texte de la case → valeur pour l'API : « 2 850,5 » → « 2850.5 » ; vide → null. */
export function fromInput(text: string): string | null {
  const cleaned = text.replace(/\s/g, '').replace(',', '.');
  return cleaned === '' ? null : cleaned;
}

/** Message d'erreur de la saisie, ou null si elle est valide (`decimals` : celles de la devise). */
export function decimalError(
  text: string,
  kind: DecimalKind,
  required = false,
  decimals = 2,
): string | null {
  const value = fromInput(text);
  if (value === null) return required ? 'Ce champ est obligatoire.' : null;
  const pattern = kind === 'percent' ? PERCENT : kind === 'rate' ? RATE : amountPattern(decimals);
  if (!pattern.test(value)) return message(kind, decimals);
  if (kind === 'percent' && Number(value) > 100) return message('percent', decimals);
  if (kind === 'rate' && Number(value) <= 0) return 'Le taux doit être supérieur à 0.';
  return null;
}

/** Même valeur ? « 2500 » = « 2 500,00 » ; vide = null. */
export function sameDecimal(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return Number(a) === Number(b);
}

/** Affichage dans la confirmation : « 2 500 FC », « 0,00012 ₿ », « 1,5 % », « 2 850,5 », « — ». */
export function displayDecimal(
  value: string | null,
  kind: DecimalKind,
  symbol?: string,
  decimals = 2,
): string {
  if (value === null) return '—';
  const n = Number(value);
  if (kind === 'percent') return `${formatNumber(n)} %`;
  if (kind === 'rate') return formatNumber(n, 8);
  return `${formatNumber(n, decimals)}${symbol ? ` ${symbol}` : ''}`;
}

export type LimitField = 'perTransaction' | 'perDay' | 'maxBalance';

/** Plage de frais telle qu'affichée (valeurs décimales de l'API, null = non saisie). */
export interface TierView {
  from: string | null;
  type: 'PERCENT' | 'FIXED';
  value: string | null;
}

/** « 0 : 500 FC · dès 10 000 FC : 1,5 % », ou « À définir » (D29). */
export function describeTiers(tiers: TierView[], symbol: string, decimals = 2): string {
  if (tiers.length === 0) return 'À définir';
  return tiers
    .map((t, i) => {
      const start = i === 0 ? '0' : `dès ${displayDecimal(t.from, 'amount', symbol, decimals)}`;
      const value =
        t.type === 'PERCENT'
          ? displayDecimal(t.value, 'percent')
          : displayDecimal(t.value, 'amount', symbol, decimals);
      return `${start} : ${value}`;
    })
    .join(' · ');
}

/** Colonnes des plafonds KYC (D4). */
export const LIMIT_FIELDS: { key: LimitField; label: string }[] = [
  { key: 'perTransaction', label: 'Par transaction' },
  { key: 'perDay', label: 'Par jour' },
  { key: 'maxBalance', label: 'Solde maximum' },
];
