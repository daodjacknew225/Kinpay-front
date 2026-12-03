import { decimalError, displayDecimal, fromInput, sameDecimal, toInput } from './settings-values';

describe('Saisie des montants (écran Paramètres)', () => {
  it('accepte la virgule et les espaces, une case vide vaut « à définir »', () => {
    expect(fromInput('2 850,5')).toBe('2850.5');
    expect(fromInput('2 850,50')).toBe('2850.50');
    expect(fromInput('  ')).toBeNull();
    expect(toInput('2850.5')).toBe('2850,5');
    expect(toInput(null)).toBe('');
  });

  it('valide montants, pourcentages et taux', () => {
    expect(decimalError('500', 'amount')).toBeNull();
    expect(decimalError('', 'amount')).toBeNull();
    expect(decimalError('', 'rate', true)).toBe('Ce champ est obligatoire.');
    expect(decimalError('-5', 'amount')).toContain('positif');
    expect(decimalError('12,345', 'amount')).toContain('2 décimales');
    expect(decimalError('100', 'percent')).toBeNull();
    expect(decimalError('100,5', 'percent')).toContain('Entre 0 et 100');
    expect(decimalError('0', 'rate')).toContain('supérieur à 0');
    expect(decimalError('2850,123456', 'rate')).toBeNull();
  });

  it('compare les valeurs sans tenir compte de l’écriture', () => {
    expect(sameDecimal('2500', '2500.00')).toBe(true);
    expect(sameDecimal(null, null)).toBe(true);
    expect(sameDecimal('0', null)).toBe(false);
  });

  it('affiche les valeurs en français', () => {
    expect(displayDecimal('2500', 'amount', 'FC')).toMatch(/^2\s500 FC$/);
    expect(displayDecimal('1.5', 'percent')).toBe('1,5 %');
    expect(displayDecimal(null, 'amount', '$')).toBe('—');
    expect(displayDecimal('2850.125', 'rate')).toMatch(/^2\s850,125$/);
  });

  it('suit les décimales de la devise : 8 pour BTC, aucune pour une devise entière (D31)', () => {
    expect(decimalError('0,00012345', 'amount', false, 8)).toBeNull();
    expect(decimalError('0,000123456', 'amount', false, 8)).toContain('8 décimales');
    expect(decimalError('12,5', 'amount', false, 0)).toBe('Nombre entier positif.');
    expect(decimalError('0,12345678', 'rate')).toBeNull();
    expect(displayDecimal('0.00012', 'amount', '₿', 8)).toBe('0,00012 ₿');
    expect(displayDecimal('0.00012', 'amount', '$')).toBe('0 $');
  });
});
