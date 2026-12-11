import {
  formatAge,
  formatDateTime,
  formatMoney,
  formatRelative,
  fullName,
  initials,
  maskIdNumber,
  maskIp,
  shortName,
} from './format';
import { passwordProblem } from './password-policy';
import { ALL_PERMISSIONS } from './permissions';

describe('noms', () => {
  it('calcule les initiales, le nom complet et le nom court', () => {
    expect(initials('Chadrack', 'Kalume')).toBe('CK');
    expect(fullName('Chadrack', 'Kalume')).toBe('Chadrack KALUME');
    expect(shortName('Merveille', 'LUKUSA')).toBe('M. Lukusa');
  });
});

describe('masquage', () => {
  it("masque le dernier octet d'une IPv4", () => {
    expect(maskIp('197.157.12.34')).toBe('197.157.12.x');
    expect(maskIp('::ffff:41.243.1.2')).toBe('41.243.1.x');
    expect(maskIp(null)).toBe('—');
  });
  it("masque le dernier groupe d'une IPv6", () => {
    expect(maskIp('2001:db8::1')).toBe('2001:db8::x');
  });
  it('ne montre que les 4 derniers chiffres de la pièce', () => {
    expect(maskIdNumber('4821')).toBe('•••• 4821');
  });
});

describe('dates en heure de Kinshasa', () => {
  it('convertit UTC vers Africa/Kinshasa (UTC+1)', () => {
    expect(formatDateTime('2026-11-28T09:42:00Z')).toBe('28/11/2026 10:42');
  });
  it('formate une durée relative', () => {
    const now = new Date('2026-11-28T12:00:00Z');
    expect(formatRelative('2026-11-28T11:55:00Z', now)).toBe('il y a 5 min');
    expect(formatRelative('2026-11-27T10:00:00Z', now)).toBe('Hier');
    expect(formatAge('2026-11-25T12:00:00Z', now)).toBe('3 j');
    expect(formatAge('2026-11-27T16:00:00Z', now)).toBe('20 h');
  });
});

describe('montants fr-CD', () => {
  it('sépare les milliers et ajoute le symbole', () => {
    expect(formatMoney(25000, 'CDF').replace(/\s/g, ' ')).toBe('25 000 FC');
    expect(formatMoney(1230, 'USD').replace(/\s/g, ' ')).toBe('1 230 $');
    // Groupement aussi à 4 chiffres (certains navigateurs l'omettent en fr-CD)
    expect(formatMoney(1000, 'CDF').replace(/\s/g, ' ')).toBe('1 000 FC');
  });
});

describe('politique de mot de passe', () => {
  it('exige 4 caractères, une lettre et un chiffre', () => {
    expect(passwordProblem('ab1')).toMatch(/4 caractères/);
    expect(passwordProblem('ab12')).toBeNull();
    expect(passwordProblem('sanschiffreaucun')).toMatch(/chiffre/);
    expect(passwordProblem('Kinshasa-2026!')).toBeNull();
  });
});

describe('permissions', () => {
  it('contient 13 écrans × 4 actions', () => {
    expect(ALL_PERMISSIONS).toHaveLength(52);
  });
});
