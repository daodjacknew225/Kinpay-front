import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { CryptoAvailabilityDto, CryptoOfferDto } from '../../domain';
import { SpaceStore } from '../../core/space/space.store';
import { makeSpaceMe } from '../../testing/space-fixtures';
import { SpaceCryptoHubPage } from './space-crypto-hub.page';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

const offer = (
  asset: string,
  assetName: string,
  network: string,
  networkName: string,
  withdrawal = true,
): CryptoOfferDto => ({
  code: `${asset}:${network}` as CryptoOfferDto['code'],
  asset,
  assetName,
  network,
  networkName,
  addressHint: '…',
  logoUrl: null,
  deposit: true,
  withdrawal,
});

const AVAILABLE: CryptoAvailabilityDto = {
  enabled: true,
  currency: 'USD',
  sandbox: false,
  testMaxAmount: null,
  depositCurrencies: [{ currency: 'USD', min: '10' }],
  offers: [
    offer('USDT', 'Tether (USDT)', 'TRC20', 'Tron (TRC20)'),
    offer('USDT', 'Tether (USDT)', 'BEP20', 'BNB Smart Chain (BEP20)'),
    // Fermée à l'envoi : « Envoyer » grisé
    offer('BTC', 'Bitcoin (BTC)', 'BTC', 'Bitcoin', false),
  ],
};

async function render(asset: string | null, availability: CryptoAvailabilityDto | 'error') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { data: {}, paramMap: convertToParamMap(asset ? { asset } : {}) } },
      },
    ],
  });
  TestBed.inject(SpaceStore).setMe(makeSpaceMe());
  const fixture = TestBed.createComponent(SpaceCryptoHubPage);
  await fixture.whenStable();
  const req = http().expectOne('/api/me/crypto/availability');
  if (availability === 'error') req.flush(null, { status: 503, statusText: 'Unavailable' });
  else req.flush(availability);
  await settle(fixture);
  // Prix indicatifs (liste seulement)
  for (const p of http().match('/api/me/crypto/prices')) {
    p.flush({
      currency: 'USD',
      provider: 'CoinGecko',
      providerUrl: 'https://www.coingecko.com',
      prices: [
        { asset: 'USDT', price: '1.0004', change24h: '-0.01', updatedAt: '2026-12-14T10:00:00Z' },
        { asset: 'BTC', price: '47970.36', change24h: '0.25', updatedAt: '2026-12-14T10:00:00Z' },
      ],
    });
  }
  await settle(fixture);
  return fixture.nativeElement as HTMLElement;
}

const http = () => TestBed.inject(HttpTestingController);
/** Attend la fin des tâches en cours (le panneau est hors de la page : ApplicationRef). */
async function stable() {
  await new Promise((r) => setTimeout(r));
  await TestBed.inject(ApplicationRef).whenStable();
}
async function settle(fixture: { whenStable: () => Promise<unknown> }) {
  await new Promise((r) => setTimeout(r));
  await fixture.whenStable();
}

describe('Rubrique Crypto money (D50) : la crypto, puis l’opération', () => {
  it('liste une carte par paire crypto / réseau proposée', async () => {
    const el = await render(null, AVAILABLE);
    expect(el.querySelector('h1')?.textContent).toBe('Crypto money');
    const cards = [...el.querySelectorAll<HTMLButtonElement>('button.cx__card')];
    expect(cards.map((a) => a.getAttribute('data-offer'))).toEqual([
      'USDT:TRC20',
      'USDT:BEP20',
      'BTC:BTC',
    ]);
    const parts = (a: Element, sel: string) =>
      [...a.querySelectorAll(sel)].map((e) => norm(e.textContent));
    expect(parts(cards[0]!, '.cx__text strong, .cx__code')).toEqual(['Tether', 'USDT']);
    expect(parts(cards[0]!, '[data-price] > *')).toEqual(['1,00 $', '▼ 0,01 %']);
    expect(parts(cards[2]!, '[data-price] > *')).toEqual(['47 970,36 $', '▲ 0,25 %']);
    expect(parts(cards[0]!, '.cx__networks span')).toEqual(['Tron (TRC20)']);
    expect(parts(cards[1]!, '.cx__networks span')).toEqual(['BNB Smart Chain (BEP20)']);
    expect(parts(cards[2]!, '.cx__networks span')).toEqual(['Bitcoin']);
    expect(el.querySelector('a.cx__op')).toBeNull();

    // Clic : panneau latéral droit (prix, courbe, actions), pas de changement de page
    cards[2]!.click();
    await stable();
    const chart = http().expectOne((r) => r.url === '/api/me/crypto/chart');
    expect(chart.request.params.get('asset')).toBe('BTC');
    expect(chart.request.params.get('range')).toBe('1D');
    chart.flush({
      asset: 'BTC',
      range: '1D',
      currency: 'USD',
      points: [
        { t: 1765700000000, price: 47000 },
        { t: 1765703600000, price: 48100.5 },
        { t: 1765707200000, price: 47970.36 },
      ],
    });
    await stable();
    const drawer = document.querySelector('kp-crypto-actions-drawer')!;
    expect(drawer.closest('.kp-drawer-panel')).not.toBeNull();
    expect(norm(drawer.querySelector('h2')?.textContent)).toBe('Bitcoin · BTC');
    expect(norm(drawer.querySelector('[data-price]')?.textContent)).toBe('47 970,36 $');
    expect(norm(drawer.querySelector('[data-change]')?.textContent)).toBe('▲ 0,25 % 24 h');
    expect(drawer.querySelector('kp-crypto-chart path')).not.toBeNull();
    expect(
      norm(drawer.querySelector('kp-crypto-chart [role="img"]')?.getAttribute('aria-label')),
    ).toBe('Courbe de prix : plus bas 47 000,00 $, plus haut 48 100,50 $, dernier 47 970,36 $');

    // Actions : Recevoir ouvre le formulaire ; Envoyer (fermé pour BTC) et les autres : « Bientôt »
    const labels = [...drawer.querySelectorAll('.dr__action-label')].map((a) =>
      norm(a.textContent),
    );
    expect(labels).toEqual(['Acheter', 'Vendre', 'Recevoir', 'Envoyer', 'Swapper']);
    const soon = [...drawer.querySelectorAll('[data-soon]')].map((a) =>
      a.getAttribute('data-soon'),
    );
    expect(soon).toEqual(['Acheter', 'Vendre', 'Envoyer', 'Swapper']);
    expect(drawer.querySelectorAll('.dr__soon')).toHaveLength(4);
    const links = [...drawer.querySelectorAll<HTMLAnchorElement>('a.dr__action')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/client/crypto/btc-btc/ajouter']);

    // Autre période : nouvelle courbe ; erreur → message, le reste du panneau reste utilisable
    drawer.querySelector<HTMLButtonElement>('[aria-label="1 semaine"]')!.click();
    await stable();
    http()
      .expectOne((r) => r.url === '/api/me/crypto/chart' && r.params.get('range') === '1W')
      .flush(null, { status: 502, statusText: 'Bad Gateway' });
    await stable();
    expect(drawer.querySelector('[data-chart-off]')).not.toBeNull();
    expect(drawer.querySelectorAll('a.dr__action')).toHaveLength(1);

    drawer.querySelector<HTMLButtonElement>('.dr__close')!.click();
    await stable();
    expect(document.querySelector('kp-crypto-actions-drawer')).toBeNull();
  });

  it('crypto choisie : ajouter ou envoyer, et retour à la liste', async () => {
    const el = await render('usdt-bep20', AVAILABLE);
    expect(el.querySelector('h1')?.textContent).toBe('Tether (USDT)');
    const ops = [...el.querySelectorAll<HTMLAnchorElement>('a.cx__op')];
    expect(ops.map((a) => a.getAttribute('href'))).toEqual([
      '/client/crypto/usdt-bep20/ajouter',
      '/client/crypto/usdt-bep20/envoyer',
    ]);
    expect(norm(el.querySelector('.cx__hero .cx__networks')?.textContent)).toBe(
      'BNB Smart Chain (BEP20)',
    );
    expect(norm(ops[0]!.textContent)).toContain('Recevoir');
    expect(norm(ops[1]!.textContent)).toContain('Envoyer');
    expect(el.querySelector('.cx__back')?.getAttribute('href')).toBe('/client/crypto');
    expect(el.querySelector('.cx__card')).toBeNull();
    TestBed.resetTestingModule();

    // Fermée à l'envoi : seulement « Recevoir »
    const btc = await render('btc', AVAILABLE);
    expect(
      [...btc.querySelectorAll<HTMLAnchorElement>('a.cx__op')].map((a) => a.getAttribute('href')),
    ).toEqual(['/client/crypto/btc/ajouter']);
  });

  it('crypto non proposée, ou crypto money fermée', async () => {
    const unknown = await render('usdt-erc20', AVAILABLE);
    expect(unknown.querySelector('[data-unknown]')).not.toBeNull();
    expect(unknown.querySelector('a.cx__op')).toBeNull();
    TestBed.resetTestingModule();

    const off = await render(null, { ...AVAILABLE, enabled: false });
    expect(off.querySelector('[data-off]')).not.toBeNull();
    TestBed.resetTestingModule();

    const error = await render(null, 'error');
    expect(norm(error.textContent)).toContain('Crypto money indisponible');
  });
});
