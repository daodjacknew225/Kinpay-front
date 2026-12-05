import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PermissionKey, SettingsResponse } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { CurrenciesPage } from './currencies.page';

type Currency = NonNullable<SettingsResponse['currencies']>[number];

function fiat(c: Omit<Currency, 'kind' | 'decimals' | 'logoUrl'>): Currency {
  return { kind: 'FIAT', decimals: 2, logoUrl: null, ...c };
}

function settings(): SettingsResponse {
  return {
    currencies: [
      fiat({ code: 'CDF', name: 'Franc congolais', symbol: 'FC', isDefault: true, isActive: true }),
      fiat({ code: 'EUR', name: 'Euro', symbol: '€', isDefault: false, isActive: false }),
      fiat({
        code: 'USD',
        name: 'Dollar américain',
        symbol: '$',
        isDefault: false,
        isActive: true,
      }),
      {
        code: 'BTC',
        kind: 'CRYPTO',
        name: 'Bitcoin',
        symbol: '₿',
        decimals: 8,
        logoUrl: '/api/public/currencies/BTC/logo?v=abc',
        isDefault: false,
        isActive: true,
      },
    ],
    exchangeRate: { current: null, history: [] },
    fees: [],
    limits: [],
    modules: [],
  };
}

async function setup(permissions: PermissionKey[] = ['CURRENCIES:VIEW', 'CURRENCIES:EDIT']) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
  const fixture = TestBed.createComponent(CurrenciesPage);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  http.expectOne('/api/admin/settings').flush(settings());
  await settle();
  return { el, http, settle };
}

describe('CurrenciesPage', () => {
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => c.remove()));

  it('deux sections, Monnaies puis Cryptomonnaies, avec logos', async () => {
    const { el } = await setup();
    expect(el.querySelector('h1')?.textContent).toBe('Devises');
    const sections = [...el.querySelectorAll('.currencies__section')];
    expect(sections.map((sec) => sec.querySelector('h2')?.textContent?.trim())).toEqual([
      'Monnaies',
      'Cryptomonnaies',
    ]);
    const codes = (sec: Element) =>
      [...sec.querySelectorAll('.currency-card__code')].map((c) => c.textContent);
    expect(codes(sections[0]!)).toEqual(['CDF', 'EUR', 'USD']);
    expect(codes(sections[1]!)).toEqual(['BTC']);
    expect(sections[0]!.textContent).toContain('3 monnaies · 2 actives');
    expect(sections[1]!.textContent).toContain('1 crypto · 1 active');

    // Logo téléversé, sinon pastille avec le symbole
    const btc = sections[1]!.querySelector('.currency-card')!;
    expect(btc.querySelector('kp-currency-logo img')?.getAttribute('src')).toBe(
      '/api/public/currencies/BTC/logo?v=abc',
    );
    expect(btc.textContent).toContain('8 décimales');
    expect(sections[1]!.textContent).toContain('CoinGecko');
    const cards = [...sections[0]!.querySelectorAll('.currency-card')];
    expect(cards[0]!.querySelector('kp-currency-logo')?.textContent?.trim()).toBe('FC');
    expect(cards[0]!.classList).toContain('is-default');
    expect(cards[0]!.textContent).toContain('Par défaut');
    expect(cards[1]!.classList).toContain('is-inactive');
    expect(cards[1]!.textContent).toContain('Désactivée');
    expect(cards[2]!.textContent).toContain('Dollar américain');
    // Plus de taux, frais, plafonds ni modules sur cet écran
    expect(el.textContent).not.toMatch(/Taux de change|Grille de frais|Plafonds|Modules/);
  });

  it('ouvre la fenêtre de modification depuis une carte', async () => {
    const { el, settle } = await setup();
    el.querySelector<HTMLButtonElement>('[aria-label="Modifier la devise USD"]')!.click();
    await settle();
    expect(document.querySelector('kp-currency-dialog h2')?.textContent).toContain('Modifier USD');
  });

  it('ouvre la fenêtre d’ajout du bon type depuis chaque section', async () => {
    const { el, settle } = await setup();
    el.querySelector<HTMLButtonElement>('.currency-add--crypto')!.click();
    await settle();
    expect(document.querySelector('kp-currency-dialog h2')?.textContent).toContain(
      'Ajouter une cryptomonnaie',
    );
  });

  it('en lecture seule : ni ajout ni modification', async () => {
    const { el } = await setup(['CURRENCIES:VIEW']);
    expect(el.querySelectorAll('.currency-card')).toHaveLength(4);
    expect(el.querySelector('.currency-add')).toBeNull();
    expect(el.querySelector('[aria-label^="Modifier la devise"]')).toBeNull();
    expect(el.querySelector('.page-header__actions > button')).toBeNull();
  });

  it('options par carte : Modifier, Taux & Frais, Plafonds KYC (désactivée : Modifier seul)', async () => {
    const { el } = await setup(['CURRENCIES:VIEW', 'CURRENCIES:EDIT', 'FEES:VIEW', 'FEES:EDIT']);
    const [cdf, eur] = [...el.querySelectorAll('.currency-card')];
    const options = (card: Element) =>
      [...card.querySelectorAll<HTMLButtonElement>('.option')].map((b) => [
        b.textContent?.trim(),
        b.disabled,
      ]);
    expect(options(cdf!)).toEqual([
      ['Modifier', false],
      ['Taux & Frais', false],
      ['Plafonds KYC', false],
    ]);
    expect(options(eur!)).toEqual([
      ['Modifier', false],
      ['Taux & Frais', true],
      ['Plafonds KYC', true],
    ]);
    expect(eur!.textContent).toContain('Réactivez la devise');
  });

  it('interrupteur : CDF verrouillé, réactiver EUR est immédiat', async () => {
    const { el, http, settle } = await setup();
    const switches = [...el.querySelectorAll<HTMLInputElement>('input[role="switch"]')];
    expect(switches[0]!.disabled).toBe(true);
    expect(switches[0]!.checked).toBe(true);

    switches[1]!.click();
    await settle();
    const req = http.expectOne('/api/admin/settings/currencies/EUR');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ isActive: true });
    req.flush(null);
    await settle();
    http.expectOne('/api/admin/settings').flush(settings());
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toBe('Devise EUR activée.');
  });

  it('désactiver demande une confirmation ; Annuler laisse la devise active', async () => {
    const { el, http, settle } = await setup();
    const usd = [...el.querySelectorAll<HTMLInputElement>('input[role="switch"]')][2]!;
    usd.click();
    await settle();
    const dialog = document.querySelector('kp-confirm-dialog')!;
    expect(dialog.textContent).toContain('Désactiver USD ?');
    [...dialog.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Annuler')!
      .click();
    await settle();
    expect(usd.checked).toBe(true);
    http.verify();
  });
});
