import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { partnerCountry } from '../../domain';
import type {
  CryptoOffersSettingsDto,
  PartnerCountryDto,
  PermissionKey,
  RateAutomationDto,
  SettingsResponse,
} from '../../domain';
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

/** Pays du mobile money (D47) : RD Congo, Côte d'Ivoire (cours saisi), Bénin (sans cours). */
function country(code: string, over: Partial<PartnerCountryDto> = {}): PartnerCountryDto {
  const c = partnerCountry(code)!;
  return {
    ...c,
    networks: [...c.networks],
    home: code === 'CD',
    isActive: true,
    rate: null,
    fees: { DEPOSIT: null, WITHDRAWAL: null },
    available: code === 'CD',
    ...over,
  };
}

function countries(): PartnerCountryDto[] {
  return [
    country('CD'),
    country('CI', {
      rate: { buy: '4.5', sell: '5', updatedAt: '2026-12-12T08:00:00.000Z' },
      fees: {
        DEPOSIT: {
          tiers: [{ from: '0', type: 'PERCENT', value: '2' }],
          updatedAt: '2026-12-12T08:00:00.000Z',
          updatedBy: 'Admin',
        },
        WITHDRAWAL: null,
      },
      available: true,
    }),
    country('BJ'),
  ];
}

/** Cours automatiques (D48) : désactivés par défaut dans ces tests. */
function automation(over: Partial<RateAutomationDto> = {}): RateAutomationDto {
  return {
    enabled: false,
    margin: '2',
    currencies: ['USD', 'XOF'],
    lastRunAt: null,
    lastError: null,
    stale: false,
    ...over,
  };
}

async function setup(
  permissions: PermissionKey[] = ['CURRENCIES:VIEW', 'CURRENCIES:EDIT'],
  partnerCountries: PartnerCountryDto[] = [],
  auto: RateAutomationDto = automation(),
  cryptoOffers: CryptoOffersSettingsDto | null = null,
) {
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
  http.expectOne('/api/admin/settings/partner-countries').flush(partnerCountries);
  http.expectOne('/api/admin/settings/rate-automation').flush(auto);
  const offers = http.expectOne('/api/admin/settings/crypto-offers');
  if (cryptoOffers) offers.flush(cryptoOffers);
  else offers.flush(null, { status: 404, statusText: 'Not Found' });
  await settle();
  return { el, http, settle };
}

describe('CurrenciesPage', () => {
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => c.remove()));

  it('section Monnaies avec logos ; Cryptomonnaies masquées (crypto money à la place)', async () => {
    const { el } = await setup();
    expect(el.querySelector('h1')?.textContent).toBe('Devises');
    const sections = [...el.querySelectorAll('.currencies__section')];
    expect(sections.map((sec) => sec.querySelector('h2')?.textContent?.trim())).toEqual([
      'Monnaies',
    ]);
    const codes = (sec: Element) =>
      [...sec.querySelectorAll('.currency-card__code')].map((c) => c.textContent);
    expect(codes(sections[0]!)).toEqual(['CDF', 'EUR', 'USD']);
    expect(sections[0]!.textContent).toContain('3 monnaies · 2 actives');
    expect(el.textContent).not.toContain('Ajouter une crypto');
    expect(el.querySelector('.currency-add--crypto')).toBeNull();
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

  it('ouvre la fenêtre d’ajout d’une monnaie', async () => {
    const { el, settle } = await setup();
    el.querySelector<HTMLButtonElement>('.currency-add')!.click();
    await settle();
    expect(document.querySelector('kp-currency-dialog h2')?.textContent).toContain(
      'Ajouter une monnaie',
    );
  });

  it('en lecture seule : ni ajout ni modification', async () => {
    const { el } = await setup(['CURRENCIES:VIEW']);
    expect(el.querySelectorAll('.currency-card')).toHaveLength(3);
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

  it('pays du mobile money (D47) : cours, frais, état ; activation immédiate', async () => {
    const { el, http, settle } = await setup(
      ['CURRENCIES:VIEW', 'CURRENCIES:EDIT', 'FEES:VIEW', 'FEES:EDIT'],
      countries(),
    );
    const section = el.querySelector('[aria-labelledby="section-countries"]')!;
    expect(section.textContent).toContain('3 pays · 2 proposés aux clients');
    const rows = [...section.querySelectorAll('.mmc__grid > li')];
    const text = (r: Element) => (r.textContent ?? '').replace(/\s+/g, ' ');
    expect(text(rows[0]!)).toContain('Grille « Mobile money » (CDF)');
    expect(rows[0]!.querySelector('input[role="switch"]')).toBeNull();
    expect(text(rows[1]!)).toContain('1 XOF = 4,5 / 5 FC');
    expect(text(rows[1]!)).toContain('Proposé');
    expect(text(rows[1]!)).toContain('2 %');
    expect(text(rows[2]!)).toContain('À saisir');
    expect(text(rows[2]!)).toContain('Cours à saisir');

    // Filtre « Cours à saisir » : seul le Bénin reste affiché
    const filter = [...section.querySelectorAll<HTMLButtonElement>('.mmc__filter')];
    expect(filter.map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Tous 3',
      'Proposés 2',
      'Cours à saisir 1',
      'Désactivés 0',
    ]);
    filter[2]!.click();
    await settle();
    expect(section.querySelectorAll('.mmc__grid > li').length).toBe(1);
    expect(text(section.querySelector('.mmc__grid > li')!)).toContain('Bénin');
    filter[0]!.click();
    await settle();

    section
      .querySelectorAll('.mmc__grid > li')[2]!
      .querySelector<HTMLInputElement>('input[role="switch"]')!
      .click();
    await settle();
    const req = http.expectOne('/api/admin/settings/partner-countries/BJ');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ isActive: false });
    req.flush(null);
    await settle();
    http.expectOne('/api/admin/settings/partner-countries').flush(countries());
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toBe('Bénin désactivé.');
  });

  it('pays du mobile money (D47) : cours et frais saisis, vérifiés puis enregistrés', async () => {
    const { el, http, settle } = await setup(
      ['CURRENCIES:VIEW', 'CURRENCIES:EDIT', 'FEES:VIEW', 'FEES:EDIT'],
      countries(),
    );
    el.querySelector<HTMLButtonElement>('[aria-label="Cours et frais — Bénin"]')!.click();
    await settle();
    const dialog = document.querySelector('kp-partner-country-dialog')!;
    expect(dialog.textContent).toContain('Cours commun avec : Côte d’Ivoire');
    const type = (selector: string, value: string) => {
      const input = dialog.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const click = (label: string) =>
      [...dialog.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!.click();

    // Vente inférieure à l'achat : refusé
    type('#pc-buy', '4,6');
    type('#pc-sell', '4');
    await settle();
    expect(dialog.textContent).toContain('La vente doit être au moins égale à l’achat.');
    type('#pc-sell', '5,1');
    // Frais du retrait : 1,5 % dès 0
    dialog.querySelectorAll<HTMLButtonElement>('.tiers__add')[1]!.click();
    await settle();
    type('#pc-tier-WITHDRAWAL-0-value', '1,5');
    await settle();
    click('Enregistrer');
    await settle();
    expect(dialog.textContent).toContain('Vérifiez les valeurs');
    click('Enregistrer');
    await settle();
    const rate = http.expectOne('/api/admin/settings/partner-currencies/XOF/rate');
    expect(rate.request.body).toEqual({ buy: '4.6', sell: '5.1' });
    rate.flush(null);
    await settle();
    const fees = http.expectOne('/api/admin/settings/partner-countries/BJ/fees');
    expect(fees.request.body).toEqual({
      direction: 'WITHDRAWAL',
      tiers: [{ from: '0', type: 'PERCENT', value: '1.5' }],
    });
    fees.flush({ changed: 1 });
    await settle();
    http.expectOne('/api/admin/settings/partner-countries').flush(countries());
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toBe(
      'Bénin : modifications enregistrées.',
    );
  });

  it('cours automatiques (D48) : état, mise à jour immédiate, nouvelle marge', async () => {
    const { el, http, settle } = await setup(
      ['CURRENCIES:VIEW', 'CURRENCIES:EDIT'],
      [],
      automation({ enabled: true, lastRunAt: '2026-12-12T06:00:00.000Z' }),
    );
    const panel = el.querySelector('.auto')!;
    const text = () => (panel.textContent ?? '').replace(/\s+/g, ' ');
    expect(text()).toContain('Activés');
    expect(text()).toContain('cours du marché − 2 % à l’achat, + 2 % à la vente');
    expect(text()).toContain('USD, XOF');
    const button = (label: string) =>
      [...panel.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;

    button('Mettre à jour maintenant').click();
    await settle();
    http
      .expectOne((r) => r.url === '/api/admin/settings/rate-automation/run' && r.method === 'POST')
      .flush(automation({ enabled: true, lastError: 'Cours absent chez le fournisseur : MWK.' }));
    await settle();
    http.expectOne('/api/admin/settings/partner-countries').flush([]);
    await settle();
    expect(text()).toContain('Cours absent chez le fournisseur : MWK.');

    button('Modifier').click();
    await settle();
    const margin = panel.querySelector<HTMLInputElement>('#auto-margin')!;
    expect(margin.value).toBe('2');
    margin.value = '30';
    margin.dispatchEvent(new Event('input'));
    await settle();
    expect(text()).toContain('20 % au plus.');
    margin.value = '1,5';
    margin.dispatchEvent(new Event('input'));
    await settle();
    button('Enregistrer').click();
    await settle();
    const req = http.expectOne(
      (r) => r.url === '/api/admin/settings/rate-automation' && r.method === 'PUT',
    );
    expect(req.request.body).toEqual({ enabled: true, margin: '1.5' });
    req.flush(automation({ enabled: true, margin: '1.5' }));
    await settle();
    http.expectOne('/api/admin/settings/partner-countries').flush([]);
    await settle();
    expect(text()).toContain('− 1,5 % à l’achat');
  });

  it('cours automatiques (D48) : le cours d’un pays se lit, il ne se saisit pas', async () => {
    const { el, settle } = await setup(
      ['CURRENCIES:VIEW', 'CURRENCIES:EDIT', 'FEES:VIEW', 'FEES:EDIT'],
      countries(),
      automation({ enabled: true }),
    );
    el.querySelector<HTMLButtonElement>('[aria-label="Cours et frais — Bénin"]')!.click();
    await settle();
    const dialog = document.querySelector('kp-partner-country-dialog')!;
    expect(dialog.querySelector<HTMLInputElement>('#pc-buy')!.disabled).toBe(true);
    expect(dialog.textContent).toContain('cours du marché ± 2 %');
  });

  it('crypto money (D50) : Recevoir et Envoyer, un interrupteur par sens et par paire', async () => {
    const offer = (code: string, assetName: string, networkName: string) => ({
      code: code as CryptoOffersSettingsDto['offers'][number],
      asset: code.split(':')[0]!,
      assetName,
      network: code.split(':')[1]!,
      networkName,
      addressHint: '',
      logoUrl: null,
      deposit: false,
      withdrawal: false,
    });
    const { el, http, settle } = await setup(undefined, [], automation(), {
      offers: ['USDT:TRC20'],
      withdrawalOffers: [],
      catalogue: [
        offer('USDT:TRC20', 'Tether (USDT)', 'Tron (TRC20)'),
        offer('USDT:BEP20', 'Tether (USDT)', 'BNB Smart Chain (BEP20)'),
      ],
    });
    const section = el.querySelector('[aria-labelledby="section-crypto-offers"]')!;
    const norm = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
    expect(norm(section.querySelector('.co__summary')?.textContent)).toBe(
      '2 paires · Recevoir : 1 ouverte · Envoyer : 0 ouverte',
    );
    const sw = (code: string, dir: string) =>
      section.querySelector<HTMLInputElement>(
        `[data-crypto-offer="${code}"][data-direction="${dir}"]`,
      )!;
    expect(sw('USDT:TRC20', 'deposit').checked).toBe(true);
    expect(sw('USDT:TRC20', 'withdrawal').checked).toBe(false);
    expect(
      norm(section.querySelector('[data-crypto-card="USDT:TRC20"] kp-badge')?.textContent),
    ).toBe('Recevoir');

    // Ouvrir l'envoi : la liste de réception est renvoyée telle quelle
    sw('USDT:TRC20', 'withdrawal').click();
    await settle();
    const req = http.expectOne('/api/admin/settings/crypto-offers');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ offers: ['USDT:TRC20'], withdrawalOffers: ['USDT:TRC20'] });
    req.flush({
      offers: ['USDT:TRC20'],
      withdrawalOffers: ['USDT:TRC20'],
      catalogue: [
        offer('USDT:TRC20', 'Tether (USDT)', 'Tron (TRC20)'),
        offer('USDT:BEP20', 'Tether (USDT)', 'BNB Smart Chain (BEP20)'),
      ],
    });
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toBe(
      'Envoyer USDT Tron (TRC20) ouvert.',
    );
    expect(
      norm(section.querySelector('[data-crypto-card="USDT:TRC20"] kp-badge')?.textContent),
    ).toBe('Recevoir et envoyer');

    // Ouvrir la réception d'une autre paire
    sw('USDT:BEP20', 'deposit').click();
    await settle();
    const req2 = http.expectOne('/api/admin/settings/crypto-offers');
    expect(req2.request.body).toEqual({
      offers: ['USDT:TRC20', 'USDT:BEP20'],
      withdrawalOffers: ['USDT:TRC20'],
    });
    req2.flush({
      offers: ['USDT:TRC20', 'USDT:BEP20'],
      withdrawalOffers: ['USDT:TRC20'],
      catalogue: [
        offer('USDT:TRC20', 'Tether (USDT)', 'Tron (TRC20)'),
        offer('USDT:BEP20', 'Tether (USDT)', 'BNB Smart Chain (BEP20)'),
      ],
    });
    await settle();
    expect(norm(section.querySelector('.co__summary')?.textContent)).toBe(
      '2 paires · Recevoir : 2 ouvertes · Envoyer : 1 ouverte',
    );
    expect(TestBed.inject(SnackbarService).current()?.text).toBe(
      'Recevoir USDT BNB Smart Chain (BEP20) ouvert.',
    );

    // Logos : un par crypto, commun à ses réseaux
    const logos = [...section.querySelectorAll('[data-logo]')].map((l) =>
      l.getAttribute('data-logo'),
    );
    expect(logos).toEqual(['USDT']);
    const choose = (file: File) => {
      const input = section.querySelector<HTMLInputElement>(
        '[data-logo="USDT"] input[type="file"]',
      )!;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
    };
    choose(new File(['x'], 'logo.gif', { type: 'image/gif' }));
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toBe(
      'Format non pris en charge : PNG, JPEG, WebP ou SVG.',
    );
    http.expectNone('/api/admin/settings/crypto-offers/logos/USDT');

    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'usdt.png', {
      type: 'image/png',
    });
    choose(png);
    await settle();
    const up = http.expectOne('/api/admin/settings/crypto-offers/logos/USDT');
    expect(up.request.method).toBe('PUT');
    expect(up.request.body).toBe(png);
    expect(up.request.headers.get('Content-Type')).toBe('image/png');
    const withLogo = (logoUrl: string | null) => ({
      offers: ['USDT:TRC20', 'USDT:BEP20'] as CryptoOffersSettingsDto['offers'],
      withdrawalOffers: [] as CryptoOffersSettingsDto['offers'],
      catalogue: [
        { ...offer('USDT:TRC20', 'Tether (USDT)', 'Tron (TRC20)'), logoUrl },
        { ...offer('USDT:BEP20', 'Tether (USDT)', 'BNB Smart Chain (BEP20)'), logoUrl },
      ],
    });
    up.flush(withLogo('/api/public/crypto/USDT/logo?v=abc123abc123'));
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toBe('Logo USDT modifié.');
    expect(
      section.querySelectorAll('img[src="/api/public/crypto/USDT/logo?v=abc123abc123"]'),
    ).toHaveLength(3);

    section.querySelector<HTMLButtonElement>('[aria-label="Retirer le logo USDT"]')!.click();
    await settle();
    const del = http.expectOne('/api/admin/settings/crypto-offers/logos/USDT');
    expect(del.request.method).toBe('DELETE');
    del.flush(withLogo(null));
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toBe('Logo USDT retiré.');
    expect(section.querySelector('img')).toBeNull();
  });
});
