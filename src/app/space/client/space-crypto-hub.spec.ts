import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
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
): CryptoOfferDto => ({
  code: `${asset}:${network}` as CryptoOfferDto['code'],
  asset,
  assetName,
  network,
  networkName,
  addressHint: '…',
});

const AVAILABLE: CryptoAvailabilityDto = {
  enabled: true,
  currency: 'USD',
  sandbox: false,
  testMaxAmount: null,
  offers: [
    offer('USDT', 'Tether (USDT)', 'TRC20', 'Tron (TRC20)'),
    offer('USDT', 'Tether (USDT)', 'BEP20', 'BNB Smart Chain (BEP20)'),
    offer('BTC', 'Bitcoin (BTC)', 'BTC', 'Bitcoin'),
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
  const req = TestBed.inject(HttpTestingController).expectOne('/api/me/crypto/availability');
  if (availability === 'error') req.flush(null, { status: 503, statusText: 'Unavailable' });
  else req.flush(availability);
  await new Promise((r) => setTimeout(r));
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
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
    expect(parts(cards[0]!, 'strong, .cx__code')).toEqual(['Tether', 'USDT']);
    expect(parts(cards[0]!, '.cx__networks span')).toEqual(['Tron (TRC20)']);
    expect(parts(cards[1]!, '.cx__networks span')).toEqual(['BNB Smart Chain (BEP20)']);
    expect(parts(cards[2]!, '.cx__networks span')).toEqual(['Bitcoin']);
    expect(el.querySelector('a.cx__op')).toBeNull();

    // Clic : panneau latéral droit avec les opérations de la paire, pas de changement de page
    cards[1]!.click();
    await new Promise((r) => setTimeout(r));
    const drawer = document.querySelector('kp-crypto-actions-drawer')!;
    expect(drawer.closest('.kp-drawer-panel')).not.toBeNull();
    expect(norm(drawer.querySelector('h2')?.textContent)).toBe('Tether · USDT');
    expect(norm(drawer.textContent)).toContain('Réseau BNB Smart Chain (BEP20)');
    const ops = [...drawer.querySelectorAll<HTMLAnchorElement>('a.dr__op')];
    expect(ops.map((a) => a.getAttribute('href'))).toEqual([
      '/client/crypto/usdt-bep20/ajouter',
      '/client/crypto/usdt-bep20/envoyer',
    ]);
    drawer.querySelector<HTMLButtonElement>('.dr__close')!.click();
    await new Promise((r) => setTimeout(r));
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
    expect(norm(ops[0]!.textContent)).toContain('Ajouter de l’argent');
    expect(norm(ops[1]!.textContent)).toContain('Envoyer');
    expect(el.querySelector('.cx__back')?.getAttribute('href')).toBe('/client/crypto');
    expect(el.querySelector('.cx__card')).toBeNull();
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
