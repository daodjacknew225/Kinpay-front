import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { CryptoAvailabilityDto, MobileMoneyOperationDto } from '../../domain';
import { SpaceStore } from '../../core/space/space.store';
import { makeSpaceMe, makeSpaceWallets } from '../../testing/space-fixtures';
import { CRYPTO_POLL_MS, SpaceCryptoPage } from './space-crypto.page';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const TRON = 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';
const BSC = '0x52908400098527886E0F7030069857D2E4169EE7';

const AVAILABLE: CryptoAvailabilityDto = {
  enabled: true,
  currency: 'USD',
  sandbox: true,
  testMaxAmount: null,
  depositCurrencies: [
    { currency: 'USD', min: '10' },
    { currency: 'CDF', min: '29000' },
  ],
  offers: [
    {
      code: 'USDT:TRC20',
      asset: 'USDT',
      assetName: 'Tether (USDT)',
      network: 'TRC20',
      networkName: 'Tron (TRC20)',
      addressHint: 'commence par T',
      logoUrl: null,
      deposit: true,
      withdrawal: true,
    },
    {
      code: 'USDT:BEP20',
      asset: 'USDT',
      assetName: 'Tether (USDT)',
      network: 'BEP20',
      networkName: 'BNB Smart Chain (BEP20)',
      addressHint: 'commence par 0x',
      logoUrl: null,
      deposit: true,
      withdrawal: true,
    },
  ],
};

function operation(over: Partial<MobileMoneyOperationDto> = {}): MobileMoneyOperationDto {
  return {
    id: 'op1',
    direction: 'DEPOSIT',
    status: 'PENDING',
    method: 'CRYPTO',
    country: 'CD',
    network: 'TRC20',
    networkName: null,
    currency: 'USD',
    amount: '10',
    fee: '0',
    accountAmount: '10',
    localCurrency: 'USD',
    localAmount: '10',
    localFee: '0',
    rate: '1',
    operator: null,
    phone: null,
    checkoutUrl: 'https://pay.fondeka.test/FDK-1',
    failureReason: null,
    note: null,
    transactionId: null,
    transactionRef: null,
    crypto: {
      asset: 'USDT',
      assetName: 'Tether (USDT)',
      network: 'TRC20',
      networkName: 'Tron (TRC20)',
      address: 'TFakeInvoiceAddress000000000000001',
      amount: '10.512345',
      expiresAt: '2030-01-01T00:30:00.000Z',
      invoiceUrl: 'https://pay.fondeka.test/FDK-1',
    },
    createdAt: '2026-12-13T10:00:00.000Z',
    completedAt: null,
    ...over,
  };
}

async function setup(
  direction: 'DEPOSIT' | 'WITHDRAWAL',
  availability = AVAILABLE,
  asset: string | null = null,
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { data: { direction }, paramMap: convertToParamMap(asset ? { asset } : {}) },
        },
      },
    ],
  });
  TestBed.inject(SpaceStore).setMe(makeSpaceMe());
  const fixture = TestBed.createComponent(SpaceCryptoPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  http.expectOne('/api/me/crypto/availability').flush(availability);
  http.expectOne('/api/me/wallets').flush(makeSpaceWallets());
  await settle();
  // Recevoir : prix indicatifs, pour saisir le montant en crypto
  for (const req of http.match('/api/me/crypto/prices')) {
    req.flush({
      prices: [
        { asset: 'USDT', price: '1.001', change24h: '0.01', updatedAt: '2026-12-14T10:00:00Z' },
      ],
    });
  }
  await settle();
  const type = (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle();
  };
  return { el, http, settle, type, submit };
}

describe('Crypto money par Fondeka (D50)', () => {
  afterEach(() => vi.useRealTimers());

  it('ajouter : crypto et réseau, devis, facture avec adresse et QR code, suivi jusqu’au crédit', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { el, http, type, submit, settle } = await setup('DEPOSIT');
    expect(el.querySelector('h1')?.textContent).toBe('Ajouter de l’argent en crypto');
    expect(
      [...el.querySelectorAll('[data-offer]')].map((i) => i.getAttribute('data-offer')),
    ).toEqual(['USDT:TRC20', 'USDT:BEP20']);
    expect(el.querySelector<HTMLInputElement>('[data-offer="USDT:TRC20"]')!.checked).toBe(true);
    expect(el.querySelector('#cr-address')).toBeNull();

    await submit();
    expect(norm(el.textContent)).toContain('Indiquez le montant.');

    // Minimum Fondeka : 10 $ par facture crypto
    type('#cr-amount', '5');
    await submit();
    expect(norm(el.textContent)).toContain('Le dépôt en crypto est de 10 $ au minimum');
    http.expectNone((r) => r.url === '/api/me/crypto/quote');

    type('#cr-amount', '10');
    await submit();
    const quote = http.expectOne((r) => r.url === '/api/me/crypto/quote');
    expect(quote.request.params.get('direction')).toBe('DEPOSIT');
    expect(quote.request.params.get('network')).toBe('TRC20');
    quote.flush({
      currency: 'USD',
      amount: '10',
      providerFee: '0.5',
      fee: '0.2',
      accountAmount: '9.8',
      payAmount: '10.5',
    });
    await settle();
    const text = norm(el.textContent);
    expect(text).toContain('Frais du partenaire');
    expect(text).toContain('Crédité sur votre compte');
    expect(text).toContain('9,8 $');

    await submit();
    const req = http.expectOne('/api/me/crypto/deposits');
    expect(req.request.body).toMatchObject({
      asset: 'USDT',
      network: 'TRC20',
      amount: '10',
      currency: 'USD',
    });
    req.flush(operation());
    await settle();
    expect(norm(el.querySelector('[data-crypto-amount]')?.textContent)).toBe('10.512345 USDT');
    expect(el.querySelector('[data-address]')?.textContent).toBe(
      'TFakeInvoiceAddress000000000000001',
    );
    expect(el.querySelector('svg.cr__qr path')?.getAttribute('d')).toBeTruthy();

    vi.advanceTimersByTime(CRYPTO_POLL_MS);
    http
      .expectOne('/api/me/mobile-money/operations/op1')
      .flush(operation({ status: 'SUCCESS', fee: '0.2', accountAmount: '9.8' }));
    await settle();
    http.expectOne('/api/me/wallets').flush(makeSpaceWallets());
    await settle();
    expect(norm(el.textContent)).toContain('Argent ajouté');
  });

  it('envoyer : adresse vérifiée selon le réseau, PIN, compte débité', async () => {
    const { el, http, type, submit, settle } = await setup('WITHDRAWAL');
    expect(el.querySelector('h1')?.textContent).toBe('Envoyer de la crypto');
    el.querySelector<HTMLInputElement>('[data-offer="USDT:BEP20"]')!.click();
    await settle();
    type('#cr-amount', '10');
    type('#cr-address', TRON);
    await submit();
    expect(norm(el.textContent)).toContain(
      'Adresse invalide pour le réseau BNB Smart Chain (BEP20).',
    );
    http.expectNone((r) => r.url === '/api/me/crypto/quote');

    type('#cr-address', BSC);
    await submit();
    http
      .expectOne((r) => r.url === '/api/me/crypto/quote')
      .flush({
        currency: 'USD',
        amount: '10',
        providerFee: '0.5',
        fee: '0',
        accountAmount: '10.5',
        payAmount: '10',
      });
    await settle();
    expect(norm(el.textContent)).toContain(BSC);
    expect(norm(el.textContent)).toContain('Total débité');

    await submit();
    expect(norm(el.textContent)).toContain('Saisissez votre code PIN');
    type('#cr-pin', '481516');
    await submit();
    const req = http.expectOne('/api/me/crypto/withdrawals');
    expect(req.request.body).toMatchObject({
      asset: 'USDT',
      network: 'BEP20',
      address: BSC,
      amount: '10',
      pin: '481516',
    });
    req.flush(
      operation({
        direction: 'WITHDRAWAL',
        status: 'FAILED',
        network: 'BEP20',
        transactionId: 't1',
        failureReason: 'Envoi refusé par le partenaire.',
        crypto: { ...operation().crypto!, network: 'BEP20', address: BSC, amount: null },
      }),
    );
    await settle();
    http.expectOne('/api/me/wallets').flush(makeSpaceWallets());
    await settle();
    const text = norm(el.textContent);
    expect(text).toContain('Envoi non abouti');
    expect(text).toContain('Votre compte a été remboursé.');
  });

  it('crypto choisie dans la rubrique : seulement ses réseaux ; crypto non proposée', async () => {
    const withBtc: CryptoAvailabilityDto = {
      ...AVAILABLE,
      offers: [
        ...AVAILABLE.offers,
        {
          code: 'BTC:BTC',
          asset: 'BTC',
          assetName: 'Bitcoin (BTC)',
          network: 'BTC',
          networkName: 'Bitcoin',
          addressHint: 'commence par bc1, 1 ou 3',
          logoUrl: null,
          deposit: true,
          withdrawal: false,
        },
      ],
    };
    const { el } = await setup('DEPOSIT', withBtc, 'usdt');
    expect(el.querySelector('h1')?.textContent).toBe('Recevoir des USDT');
    expect(
      [...el.querySelectorAll('[data-offer]')].map((i) => i.getAttribute('data-offer')),
    ).toEqual(['USDT:TRC20', 'USDT:BEP20']);
    expect(norm(el.querySelector('legend')?.textContent)).toBe('Réseau');
    expect(el.querySelector('.cr__change')?.getAttribute('href')).toBe('/client/crypto');
    TestBed.resetTestingModule();

    const pair = await setup('DEPOSIT', withBtc, 'usdt-bep20');
    expect(pair.el.querySelector('h1')?.textContent).toBe('Recevoir des USDT (BEP20)');
    expect(pair.el.querySelector<HTMLFieldSetElement>('fieldset.cr__offers')!.hidden).toBe(true);
    expect(norm(pair.el.querySelector('.cr__change')?.textContent)).toContain(
      'Réseau BNB Smart Chain (BEP20)',
    );
    expect(norm(pair.el.textContent)).toContain('Uniquement du USDT sur le réseau BNB Smart Chain');
    TestBed.resetTestingModule();

    const other = await setup('WITHDRAWAL', AVAILABLE, 'eth-erc20');
    expect(other.el.querySelector('h1')?.textContent).toBe('Envoyer des ETH (ERC20)');
    expect(other.el.querySelector('[data-unknown]')).not.toBeNull();
    expect(other.el.querySelector('form')).toBeNull();
  });

  it('crypto money fermée : message, pas de formulaire', async () => {
    const { el } = await setup('DEPOSIT', { ...AVAILABLE, enabled: false, offers: [] });
    expect(el.querySelector('[data-off]')).not.toBeNull();
    expect(el.querySelector('#cr-amount')).toBeNull();
  });
  it('recevoir en francs : minimum converti, devis et facture en CDF, portefeuille en francs', async () => {
    const { el, http, type, submit, settle } = await setup('DEPOSIT');
    expect([...el.querySelectorAll('[data-unit]')].map((i) => i.getAttribute('data-unit'))).toEqual(
      ['CRYPTO', 'USD', 'CDF'],
    );
    el.querySelector<HTMLInputElement>('[data-unit="CDF"]')!.click();
    await settle();
    expect(norm(el.querySelector('label[for="cr-amount"]')?.textContent)).toBe(
      'Montant à ajouter (francs)',
    );
    expect(norm(el.textContent)).toContain('Minimum 29 000 FC.');
    expect(norm(el.textContent)).toContain('Mon solde en francs');

    type('#cr-amount', '20000');
    await submit();
    expect(norm(el.textContent)).toContain('Le dépôt en crypto est de 10 $ au minimum');
    http.expectNone((r) => r.url === '/api/me/crypto/quote');

    type('#cr-amount', '30000');
    await submit();
    const quote = http.expectOne((r) => r.url === '/api/me/crypto/quote');
    expect(quote.request.params.get('currency')).toBe('CDF');
    expect(quote.request.params.get('amount')).toBe('30000');
    quote.flush({
      currency: 'CDF',
      amount: '30000',
      providerFee: '5813',
      fee: '0',
      accountAmount: '30000',
      payAmount: '35813',
    });
    await settle();
    expect(norm(el.textContent)).toContain('35 813 FC');

    await submit();
    const req = http.expectOne('/api/me/crypto/deposits');
    expect(req.request.body).toMatchObject({ amount: '30000', currency: 'CDF' });
    req.flush(operation({ currency: 'CDF', amount: '30000', accountAmount: '30000' }));
    await settle();
    expect(el.querySelector('[data-address]')).not.toBeNull();
  });

  it('recevoir en crypto : quantité convertie en dollars au prix du moment', async () => {
    const { el, http, type, submit, settle } = await setup('DEPOSIT');
    el.querySelector<HTMLInputElement>('[data-unit="CRYPTO"]')!.click();
    await settle();
    expect(norm(el.querySelector('label[for="cr-amount"]')?.textContent)).toBe(
      'Montant à recevoir (USDT)',
    );
    type('#cr-amount', '20');
    await settle();
    expect(norm(el.querySelector('[data-equivalent]')?.textContent)).toContain('≈ 20,02 $');

    await submit();
    const quote = http.expectOne((r) => r.url === '/api/me/crypto/quote');
    expect(quote.request.params.get('amount')).toBe('20.02');
    expect(quote.request.params.get('currency')).toBe('USD');
    quote.flush({
      currency: 'USD',
      amount: '20.02',
      providerFee: '2.5',
      fee: '0',
      accountAmount: '20.02',
      payAmount: '22.52',
    });
    await settle();
    expect(norm(el.querySelector('.cr__equiv')?.textContent)).toBe('≈ 20 USDT');

    await submit();
    const req = http.expectOne('/api/me/crypto/deposits');
    expect(req.request.body).toMatchObject({ amount: '20.02', currency: 'USD' });
    req.flush(operation());
    await settle();
  });

  it('envoyer : seulement les paires ouvertes à l’envoi ; aucune = bientôt', async () => {
    const closed: CryptoAvailabilityDto = {
      ...AVAILABLE,
      offers: AVAILABLE.offers.map((o) => ({ ...o, withdrawal: o.network === 'TRC20' })),
    };
    const first = await setup('WITHDRAWAL', closed);
    expect(
      [...first.el.querySelectorAll('[data-offer]')].map((i) => i.getAttribute('data-offer')),
    ).toEqual(['USDT:TRC20']);
    expect(first.el.querySelector('[data-unit]')).toBeNull();
    TestBed.resetTestingModule();

    const none: CryptoAvailabilityDto = {
      ...AVAILABLE,
      offers: AVAILABLE.offers.map((o) => ({ ...o, withdrawal: false })),
    };
    const { el } = await setup('WITHDRAWAL', none, 'usdt-trc20');
    expect(norm(el.textContent)).toContain('Envoi bientôt disponible');
  });
});
