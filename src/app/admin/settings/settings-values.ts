import { formatNumber } from '../../domain';

/**
 * Saisie des montants, taux et pourcentages (fenêtres « Taux & Frais » et « Plafonds KYC »).
 * L'API échange des chaînes décimales (« 2850.5 ») ; l'écran affiche et accepte la virgule (« 2 850,5 »).
 * Une case vide vaut null : « à définir ».
 */

export type DecimalKind = 'amount' | 'percent' | 'rate';

const PATTERNS: Record<DecimalKind, RegExp> = {
  amount: /^\d{1,16}(\.\d{1,2})?$/,
  percent: /^\d{1,3}(\.\d{1,2})?$/,
  rate: /^\d{1,12}(\.\d{1,6})?$/,
};

const MESSAGES: Record<DecimalKind, string> = {
  amount: 'Nombre positif, 2 décimales au plus.',
  percent: 'Entre 0 et 100, 2 décimales au plus.',
  rate: 'Nombre positif, 6 décimales au plus.',
};

/** Valeur de l'API → texte de la case : « 2850.5 » → « 2850,5 » ; null → « ». */
export function toInput(value: string | null): string {
  return value === null ? '' : value.replace('.', ',');
}

/** Texte de la case → valeur pour l'API : « 2 850,5 » → « 2850.5 » ; vide → null. */
export function fromInput(text: string): string | null {
  const cleaned = text.replace(/\s/g, '').replace(',', '.');
  return cleaned === '' ? null : cleaned;
}

/** Message d'erreur de la saisie, ou null si elle est valide. */
export function decimalError(text: string, kind: DecimalKind, required = false): string | null {
  const value = fromInput(text);
  if (value === null) return required ? 'Ce champ est obligatoire.' : null;
  if (!PATTERNS[kind].test(value)) return MESSAGES[kind];
  if (kind === 'percent' && Number(value) > 100) return MESSAGES.percent;
  if (kind === 'rate' && Number(value) <= 0) return 'Le taux doit être supérieur à 0.';
  return null;
}

/** Même valeur ? « 2500 » = « 2 500,00 » ; vide = null. */
export function sameDecimal(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return Number(a) === Number(b);
}

/** Affichage dans la confirmation : « 2 500 FC », « 1,5 % », « 2 850,5 », « — ». */
export function displayDecimal(value: string | null, kind: DecimalKind, symbol?: string): string {
  if (value === null) return '—';
  const n = Number(value);
  if (kind === 'percent') return `${formatNumber(n)} %`;
  if (kind === 'rate') {
    return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 }).format(n);
  }
  return `${formatNumber(n)}${symbol ? ` ${symbol}` : ''}`;
}

export type LimitField = 'perTransaction' | 'perDay' | 'maxBalance';

/** Plage de frais telle qu'affichée (valeurs décimales de l'API, null = non saisie). */
export interface TierView {
  from: string | null;
  type: 'PERCENT' | 'FIXED';
  value: string | null;
}

/** « 0 : 500 FC · dès 10 000 FC : 1,5 % », ou « À définir » (D29). */
export function describeTiers(tiers: TierView[], symbol: string): string {
  if (tiers.length === 0) return 'À définir';
  return tiers
    .map((t, i) => {
      const start = i === 0 ? '0' : `dès ${displayDecimal(t.from, 'amount', symbol)}`;
      const value =
        t.type === 'PERCENT'
          ? displayDecimal(t.value, 'percent')
          : displayDecimal(t.value, 'amount', symbol);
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
