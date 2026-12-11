import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { ERROR_MESSAGES } from '../../domain';
import type { MobileMoneyOperationDto } from '../../domain';
import { SpaceStore } from '../../core/space/space.store';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { makeSpaceMe, makeSpaceWallets } from '../../testing/space-fixtures';
import {
  MOBILE_MONEY_POLL_MS,
  OPEN_PAYMENT_PAGE,
  SpaceMobileMoneyPage,
} from './space-mobile-money.page';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

function operation(over: Partial<MobileMoneyOperationDto> = {}): MobileMoneyOperationDto {
  return {
    id: 'op1',
    direction: 'DEPOSIT',
    status: 'PENDING',
    method: 'MOBILE_MONEY',
    currency: 'CDF',
    amount: '10000',
    fee: '100',
    accountAmount: '9900',
    operator: 'MPESA',
    phone: '+243812345678',
    checkoutUrl: null,
    failureReason: null,
    note: null,
    transactionId: null,
    transactionRef: null,
    createdAt: '2026-12-11T10:00:00.000Z',
    completedAt: null,
    ...over,
  };
}

async function setup(
  direction: 'DEPOSIT' | 'WITHDRAWAL',
  enabled = true,
  opts: { hosted?: boolean; query?: Record<string, string> } = {},
) {
  const openPage = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: OPEN_PAYMENT_PAGE, useValue: openPage },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { data: { direction }, queryParamMap: convertToParamMap(opts.query ?? {}) },
        },
      },
    ],
  });
  TestBed.inject(SpaceStore).setMe(makeSpaceMe());
  const fixture = TestBed.createComponent(SpaceMobileMoneyPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  http.expectOne('/api/me/mobile-money/availability').flush({
    enabled,
    currency: 'CDF',
    operators: [],
    testMaxAmount: enabled ? '5000' : null,
    hosted: {
      methods: opts.hosted ? ['CARD', 'CRYPTO'] : [],
      currency: 'USD',
      testMaxAmount: opts.hosted ? '20' : null,
    },
  });
  http.expectOne('/api/me/wallets').flush(makeSpaceWallets());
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
  return { fixture, el, http, settle, type, submit, openPage };
}

describe('Mobile money par SasPay (D45)', () => {
  afterEach(() => vi.useRealTimers());

  it('ajouter de l’argent : numéro du client prérempli, frais, demande puis suivi jusqu’au crédit', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { el, http, type, submit, settle } = await setup('DEPOSIT');
    expect(el.querySelector('h1')?.textContent).toBe('Ajouter de l’argent');
    expect(el.querySelector<HTMLInputElement>('#mm-phone')!.value).toBe('+243 81 234 5678');
    expect(el.querySelector<HTMLSelectElement>('#mm-operator')!.value).toBe('MPESA');
    expect(norm(el.textContent)).toContain(
      'Recette : opérations réelles, 5 000 FC au plus, numéros de test seulement.',
    );

    type('#mm-amount', '10 000');
    await submit();
    const quote = http.expectOne((r) => r.url === '/api/me/mobile-money/quote');
    expect(quote.request.params.get('direction')).toBe('DEPOSIT');
    expect(quote.request.params.get('amount')).toBe('10000');
    quote.flush({ fee: '100', accountAmount: '9900' });
    await settle();
    const text = norm(el.textContent);
    expect(text).toContain('Crédité sur votre compte9 900 FC');
    expect(text).toContain('une demande de paiement arrive sur le +243 81 234 5678');
    expect(el.querySelector('#mm-pin')).toBeNull();

    await submit();
    const req = http.expectOne('/api/me/mobile-money/deposits');
    expect(req.request.body).toMatchObject({
      currency: 'CDF',
      amount: '10000',
      operator: 'MPESA',
      phone: '+243812345678',
    });
    req.flush(operation());
    await settle();
    expect(norm(el.textContent)).toContain('En attente de confirmation');

    vi.advanceTimersByTime(MOBILE_MONEY_POLL_MS);
    http.expectOne('/api/me/mobile-money/operations/op1').flush(operation());
    await settle();
    expect(norm(el.textContent)).toContain('En attente de confirmation');

    vi.advanceTimersByTime(MOBILE_MONEY_POLL_MS);
    http
      .expectOne('/api/me/mobile-money/operations/op1')
      .flush(operation({ status: 'SUCCESS', transactionRef: 'KP-20261211-000004' }));
    await settle();
    http.expectOne('/api/me/wallets').flush(makeSpaceWallets());
    await settle();
    expect(norm(el.textContent)).toContain('Argent ajouté');
    expect(norm(el.textContent)).toContain('KP-20261211-000004');
    // Suivi arrêté une fois l'issue connue
    vi.advanceTimersByTime(MOBILE_MONEY_POLL_MS * 2);
    http.expectNone('/api/me/mobile-money/operations/op1');
  });

  it('vers mobile money : code PIN exigé, refus du PIN, échec remboursé', async () => {
    const { el, http, type, submit, settle } = await setup('WITHDRAWAL');
    expect(el.querySelector('h1')?.textContent).toBe('Vers mobile money');
    expect(el.querySelector<HTMLInputElement>('#mm-phone')!.value).toBe('');
    type('#mm-phone', '099 123 4567');
    await settle();
    expect(el.querySelector<HTMLSelectElement>('#mm-operator')!.value).toBe('AIRTEL_MONEY');
    type('#mm-amount', '10000');
    await submit();
    http
      .expectOne((r) => r.url === '/api/me/mobile-money/quote')
      .flush({ fee: '200', accountAmount: '10200' });
    await settle();
    expect(norm(el.textContent)).toContain('Total débité10 200 FC');

    await submit();
    expect(norm(el.textContent)).toContain('Saisissez votre code PIN à 6 chiffres.');
    type('#mm-pin', '000000');
    await submit();
    http
      .expectOne('/api/me/mobile-money/withdrawals')
      .flush(
        { error: { code: 'TRANSFER_PIN_INVALID', message: ERROR_MESSAGES.TRANSFER_PIN_INVALID } },
        { status: 400, statusText: 'Bad Request' },
      );
    await settle();
    expect(norm(el.textContent)).toContain(ERROR_MESSAGES.TRANSFER_PIN_INVALID);

    type('#mm-pin', '481516');
    await submit();
    const req = http.expectOne('/api/me/mobile-money/withdrawals');
    expect(req.request.body).toMatchObject({
      pin: '481516',
      phone: '+243991234567',
      operator: 'AIRTEL_MONEY',
    });
    req.flush(
      operation({
        direction: 'WITHDRAWAL',
        status: 'FAILED',
        operator: 'AIRTEL_MONEY',
        phone: '+243991234567',
        failureReason: 'Numéro refusé par l’opérateur.',
        transactionId: 't1',
      }),
    );
    await settle();
    http.expectOne('/api/me/wallets').flush(makeSpaceWallets());
    await settle();
    const text = norm(el.textContent);
    expect(text).toContain('Envoi non abouti');
    expect(text).toContain('Numéro refusé par l’opérateur. Votre compte a été remboursé.');
  });

  it('service indisponible : message, aucun formulaire', async () => {
    const { el } = await setup('DEPOSIT', false);
    expect(norm(el.textContent)).toContain('Service momentanément indisponible');
    expect(el.querySelector('form')).toBeNull();
  });

  it('erreur de l’API à la demande : message affiché, on reste sur la vérification', async () => {
    const { http, type, submit, settle } = await setup('DEPOSIT');
    const error = vi.spyOn(TestBed.inject(SnackbarService), 'error');
    type('#mm-amount', '9000000');
    await submit();
    http
      .expectOne((r) => r.url === '/api/me/mobile-money/quote')
      .flush({ fee: '0', accountAmount: '9000000' });
    await settle();
    await submit();
    http.expectOne('/api/me/mobile-money/deposits').flush(
      {
        error: {
          code: 'MOBILE_MONEY_TEST_RESTRICTED',
          message: ERROR_MESSAGES.MOBILE_MONEY_TEST_RESTRICTED,
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect(error).toHaveBeenCalledWith(ERROR_MESSAGES.MOBILE_MONEY_TEST_RESTRICTED);
  });

  it('carte bancaire (D46) : USD, sans numéro, page de paiement SasPay ouverte', async () => {
    const { el, http, type, submit, settle, openPage } = await setup('DEPOSIT', true, {
      hosted: true,
    });
    expect(norm(el.textContent)).toContain('carte bancaire ou crypto');
    // Étape 1 : choix du moyen, avant le formulaire
    expect(norm(el.querySelector('.mm__stepper')?.textContent)).toBe(
      'MoyenMontantVérificationPaiement',
    );
    expect(el.querySelector('#mm-amount')).toBeNull();
    const card = el.querySelector<HTMLButtonElement>('[data-method="CARD"]')!;
    expect(norm(card.textContent)).toContain('Visa, Mastercard');
    card.click();
    await settle();
    expect(norm(el.textContent)).toContain('Carte bancaireVisa, Mastercard · USD');
    expect(el.querySelector('#mm-phone')).toBeNull();
    expect(norm(el.querySelector('label[for="mm-amount"]')?.textContent)).toBe('Montant ($)');
    expect(norm(el.textContent)).toContain('Recette : opérations réelles, 20 $ au plus');
    // Montants rapides en dollars, sans dépasser le plafond de recette (20 $)
    const presets = [...el.querySelectorAll<HTMLButtonElement>('.mm__preset')];
    expect(presets.map((b) => norm(b.textContent))).toEqual(['1 $', '5 $', '10 $', '20 $']);
    presets[1]!.click();
    await settle();
    expect(el.querySelector<HTMLInputElement>('#mm-amount')!.value).toBe('5');
    type('#mm-amount', '12,50');
    await submit();
    const quote = http.expectOne((r) => r.url === '/api/me/mobile-money/quote');
    expect(quote.request.params.get('method')).toBe('CARD');
    expect(quote.request.params.get('currency')).toBe('USD');
    expect(quote.request.params.get('amount')).toBe('12.50');
    quote.flush({ fee: '0', accountAmount: '12.5' });
    await settle();
    expect(norm(el.textContent)).toContain('Moyen de paiementCarte bancaire');
    expect(norm(el.textContent)).toContain('page de paiement sécurisée');

    await submit();
    const req = http.expectOne('/api/me/mobile-money/hosted-deposits');
    expect(req.request.body).toMatchObject({ method: 'CARD', currency: 'USD', amount: '12.50' });
    req.flush(
      operation({
        method: 'CARD',
        currency: 'USD',
        amount: '12.5',
        fee: '0',
        accountAmount: '12.5',
        operator: null,
        phone: null,
        checkoutUrl: 'https://pay.saspay.me/c/op1',
      }),
    );
    await settle();
    expect(openPage).toHaveBeenCalledWith('https://pay.saspay.me/c/op1');
    expect(norm(el.textContent)).toContain('Terminez le paiement sur la page sécurisée de SasPay');
  });

  it('retour depuis la page de paiement : l’opération reprend son suivi', async () => {
    const { el, http, settle } = await setup('DEPOSIT', true, {
      hosted: true,
      query: { operation: 'op9' },
    });
    http.expectOne('/api/me/mobile-money/operations/op9').flush(
      operation({
        id: 'op9',
        method: 'CRYPTO',
        status: 'SUCCESS',
        currency: 'USD',
        amount: '10',
        fee: '0',
        accountAmount: '10',
        operator: null,
        phone: null,
        transactionRef: 'KP-20261211-000009',
      }),
    );
    await settle();
    http.expectOne('/api/me/wallets').flush(makeSpaceWallets());
    await settle();
    const text = norm(el.textContent);
    expect(text).toContain('Argent ajouté');
    expect(text).toContain('Crypto');
    expect(text).toContain('KP-20261211-000009');
  });
});
