import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { ERROR_MESSAGES, partnerCountry } from '../../domain';
import type { MobileMoneyCountryDto, MobileMoneyOperationDto } from '../../domain';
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
    country: 'CD',
    network: 'vodacom_cd',
    networkName: null,
    currency: 'CDF',
    amount: '10000',
    fee: '100',
    accountAmount: '9900',
    localCurrency: 'CDF',
    localAmount: '10000',
    localFee: '100',
    rate: '1',
    operator: 'MPESA',
    phone: '+243812345678',
    checkoutUrl: null,
    failureReason: null,
    note: null,
    transactionId: null,
    transactionRef: null,
    crypto: null,
    createdAt: '2026-12-11T10:00:00.000Z',
    completedAt: null,
    ...over,
  };
}

/** Réseaux ou opérateurs dont le cadre est sélectionné. */
const pressed = (el: HTMLElement) =>
  [...el.querySelectorAll('[data-network][aria-pressed="true"]')].map((b) =>
    b.getAttribute('data-network'),
  );

/** Pays tel que l'API le renvoie : réseaux ouverts chez SasPay (my-rates). */
function openCountry(code: string): MobileMoneyCountryDto {
  const c = partnerCountry(code)!;
  return {
    ...c,
    networks: c.networks.map((n) => ({
      ...n,
      // MTN Côte d'Ivoire : envois seulement ; Orange Côte d'Ivoire : code de paiement
      deposit: n.code !== 'mtn_ci',
      withdrawal: true,
      otpRequired: n.code === 'orange_ci',
      otpInstructions:
        n.code === 'orange_ci' ? 'Composez #144*82# puis choisissez l’option 2.' : null,
    })),
  };
}

const HOME = openCountry('CD');
const IVORY_COAST = openCountry('CI');
const CONGO_USD = openCountry('XC');

async function setup(
  direction: 'DEPOSIT' | 'WITHDRAWAL',
  enabled = true,
  opts: {
    hosted?: boolean;
    query?: Record<string, string>;
    abroad?: boolean;
    /** RD Congo en dollars (pays XC du partenaire). */
    dollars?: boolean;
    /** Moyen imposé par la rubrique (Mobile money, Crypto money). */
    method?: 'MOBILE_MONEY' | 'CRYPTO';
  } = {},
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
          snapshot: {
            data: { direction, ...(opts.method ? { method: opts.method } : {}) },
            queryParamMap: convertToParamMap(opts.query ?? {}),
          },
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
    // Pays ouverts (D47) : RD Congo, plus la Côte d'Ivoire si demandé
    countries: [HOME, ...(opts.dollars ? [CONGO_USD] : []), ...(opts.abroad ? [IVORY_COAST] : [])],
    walletCurrencies: ['CDF', 'EUR', 'USD'],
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
  const choose = (selector: string, value: string) => {
    const select = el.querySelector<HTMLSelectElement>(selector)!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
  };
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle();
  };
  /** Étape 1 : ouvre la liste des pays, choisit le pays, puis « Continuer ». */
  const pickCountry = async (code: string) => {
    el.querySelector<HTMLButtonElement>('.cs__trigger')!.click();
    await settle();
    el.querySelector<HTMLElement>(`[data-country="${code}"]`)!.click();
    await settle();
    expect(el.querySelector('[role="listbox"]')).toBeNull();
    [...el.querySelectorAll('button')].find((b) => norm(b.textContent) === 'Continuer')!.click();
    await settle();
  };
  return { fixture, el, http, settle, type, choose, submit, openPage, pickCountry };
}

describe('Mobile money par SasPay (D45)', () => {
  afterEach(() => vi.useRealTimers());

  it('ajouter de l’argent : numéro du client prérempli, frais, demande puis suivi jusqu’au crédit', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { el, http, type, submit, settle } = await setup('DEPOSIT');
    expect(el.querySelector('h1')?.textContent).toBe('Ajouter de l’argent');
    // Indicatif devant le champ, numéro du client sans l'indicatif
    expect(norm(el.querySelector('.phone-field__dial')?.textContent)).toBe('+243');
    expect(el.querySelector<HTMLInputElement>('#mm-phone')!.value).toBe('81 234 5678');
    // Opérateur déduit du numéro : son cadre est sélectionné
    expect(pressed(el)).toEqual(['MPESA']);
    expect(norm(el.querySelector('[data-network="ORANGE_MONEY"]')?.textContent)).toBe(
      'orange Orange Money',
    );
    expect(norm(el.textContent)).toContain(
      'Recette : opérations réelles, 5 000 FC au plus par opération.',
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
    expect(el.querySelector('h1')?.textContent).toBe('Envoyer vers mobile money');
    expect(el.querySelector<HTMLInputElement>('#mm-phone')!.value).toBe('');
    type('#mm-phone', '099 123 4567');
    await settle();
    expect(pressed(el)).toEqual(['AIRTEL_MONEY']);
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
        localCurrency: 'USD',
        localAmount: '12.5',
        localFee: '0',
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
        localCurrency: 'USD',
        localAmount: '10',
        localFee: '0',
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

  it('autre pays (D47) : réseau, indicatif, portefeuille en dollars, montant converti', async () => {
    const { el, http, type, submit, settle, pickCountry } = await setup('DEPOSIT', true, {
      abroad: true,
    });
    expect(norm(el.textContent)).toContain('en RD Congo ou dans un autre pays');
    // Étape 1 : le pays, seul
    expect(norm(el.querySelector('.mm__stepper')?.textContent)).toBe(
      'PaysMontantVérificationPaiement',
    );
    expect(el.querySelector('#mm-amount')).toBeNull();
    // Liste déroulante : RD Congo par défaut, drapeau, nom et indicatif
    const trigger = el.querySelector<HTMLButtonElement>('.cs__trigger')!;
    expect(norm(trigger.textContent)).toBe('RD Congo+243');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    trigger.click();
    await settle();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(norm(el.querySelector('[data-country="CD"]')?.textContent)).toBe(
      'RD Congo' + 'M-Pesa (Vodacom), Orange Money, Airtel Money, Afrimoney (Africell)' + '+243',
    );
    expect(el.querySelector('[data-country="CD"]')!.getAttribute('aria-selected')).toBe('true');
    trigger.click();
    await settle();
    await pickCountry('CI');
    expect(norm(el.querySelector('.mm__chosen')?.textContent)).toContain('Côte d’Ivoire');
    expect(norm(el.querySelector('.phone-field__dial')?.textContent)).toBe('+225');
    // Réseaux du pays à la place des opérateurs, numéro vidé, dollars par défaut
    expect(el.querySelector('[data-network="MPESA"]')).toBeNull();
    expect(
      [...el.querySelectorAll('[data-network]')].map((b) => b.getAttribute('data-network')),
    ).toEqual(['moov_ci', 'orange_ci', 'wave_ci']);
    expect(pressed(el)).toEqual([]);
    expect(el.querySelector<HTMLInputElement>('#mm-phone')!.value).toBe('');
    expect(
      el.querySelector('[data-wallet][aria-pressed="true"]')?.getAttribute('data-wallet'),
    ).toBe('USD');
    // Tous les portefeuilles, avec leur solde ; l'euro sera ouvert au premier ajout
    expect([...el.querySelectorAll('[data-wallet]')].map((w) => norm(w.textContent))).toEqual([
      'FCFranc congolaisSolde : 19 800 FC',
      '€EuroNouveau portefeuille',
      '$Dollar américainSolde : 0 $',
    ]);
    expect(norm(el.querySelector('label[for="mm-amount"]')?.textContent)).toBe('Montant (XOF)');
    expect(el.querySelectorAll('.mm__preset')).toHaveLength(0);

    type('#mm-phone', '+243 81 234 5678');
    type('#mm-amount', '10000');
    await submit();
    expect(norm(el.textContent)).toContain(
      'Numéro invalide : indiquez le numéro sans l’indicatif +225.',
    );
    expect(norm(el.textContent)).toContain('Choisissez le réseau.');
    http.expectNone((r) => r.url === '/api/me/mobile-money/quote');

    type('#mm-phone', '07 07 12 34 56');
    el.querySelector<HTMLButtonElement>('[data-network="orange_ci"]')!.click();
    await submit();
    const quote = http.expectOne((r) => r.url === '/api/me/mobile-money/quote');
    expect(quote.request.params.get('country')).toBe('CI');
    expect(quote.request.params.get('currency')).toBe('USD');
    expect(quote.request.params.get('amount')).toBe('10000');
    quote.flush({
      fee: '0.31',
      accountAmount: '15.2',
      currency: 'USD',
      localCurrency: 'XOF',
      localFee: '200',
      rate: '0.001551724138',
    });
    await settle();
    const text = norm(el.textContent);
    expect(text).toContain('Vous payez10 000 XOF');
    expect(text).toContain('Orange Money');
    expect(text).toContain('PaysCôte d’Ivoire');
    expect(text).toContain('Frais KinPay200 XOF');
    expect(text).toContain('Taux KinPay1 $ = 644,44 XOF');
    expect(text).toContain('Crédité sur votre compte15,2 $');
    // Orange Côte d'Ivoire : code de paiement généré sur le téléphone, exigé avant « Payer »
    expect(norm(el.querySelector('label[for="mm-otp"]')?.parentElement?.textContent)).toContain(
      'Composez #144*82# puis choisissez l’option 2.',
    );
    await submit();
    expect(norm(el.textContent)).toContain(
      'Saisissez le code de paiement généré sur votre téléphone.',
    );
    http.expectNone('/api/me/mobile-money/deposits');
    type('#mm-otp', ' 4821 ');

    await submit();
    const req = http.expectOne('/api/me/mobile-money/deposits');
    expect(req.request.body).toMatchObject({
      country: 'CI',
      network: 'orange_ci',
      currency: 'USD',
      amount: '10000',
      phone: '+2250707123456',
      otp: '4821',
    });
    expect(req.request.body).not.toHaveProperty('operator');
    req.flush(
      operation({
        country: 'CI',
        network: 'orange_ci',
        networkName: 'Orange Money',
        operator: null,
        phone: '+2250707123456',
        currency: 'USD',
        amount: '15.51',
        fee: '0.31',
        accountAmount: '15.2',
        localCurrency: 'XOF',
        localAmount: '10000',
        localFee: '200',
        rate: '0.001551724138',
      }),
    );
    await settle();
    expect(norm(el.textContent)).toContain('10 000 XOF');
    expect(norm(el.textContent)).toContain('Orange Money (Côte d’Ivoire) · +2250707123456');
  });

  it('RD Congo en dollars : drapeau de la RDC, réseaux en dollars, numéro et réseau devinés', async () => {
    const { el, http, submit, pickCountry } = await setup('DEPOSIT', true, { dollars: true });
    await pickCountry('XC');
    expect(norm(el.querySelector('.mm__chosen')?.textContent)).toContain('RD Congo (dollars)');
    expect(el.querySelector('.mm__chosen img')?.getAttribute('src')).toBe('/flags/cd.svg');
    expect(norm(el.querySelector('.phone-field__dial')?.textContent)).toBe('+243');
    expect(
      [...el.querySelectorAll('[data-network]')].map((b) => b.getAttribute('data-network')),
    ).toEqual(['vodacom_cd_usd', 'orange_cd_usd', 'airtel_cd_usd']);
    // Numéro du client prérempli : 81… = M-Pesa, en dollars
    expect(el.querySelector<HTMLInputElement>('#mm-phone')!.value).not.toBe('');
    expect(pressed(el)).toEqual(['vodacom_cd_usd']);
    expect(
      el.querySelector('[data-wallet][aria-pressed="true"]')?.getAttribute('data-wallet'),
    ).toBe('USD');
    expect(norm(el.querySelector('label[for="mm-amount"]')?.textContent)).toBe('Montant ($)');

    const amount = el.querySelector<HTMLInputElement>('#mm-amount')!;
    amount.value = '10';
    amount.dispatchEvent(new Event('input'));
    await submit();
    const quote = http.expectOne((r) => r.url === '/api/me/mobile-money/quote');
    expect(quote.request.params.get('country')).toBe('XC');
    expect(quote.request.params.get('currency')).toBe('USD');
    quote.flush({ fee: '0', accountAmount: '10', currency: 'USD' });
  });

  it('plusieurs moyens et pays (D47) : pays à l’étape 1, moyen à l’étape 2', async () => {
    const { el, settle, pickCountry } = await setup('DEPOSIT', true, {
      hosted: true,
      abroad: true,
    });
    expect(norm(el.querySelector('.mm__stepper')?.textContent)).toBe(
      'PaysMoyenMontantVérificationPaiement',
    );
    expect(el.querySelector('[data-method]')).toBeNull();
    await pickCountry('CI');
    // Étape 2 : le moyen, avec le pays choisi et « Changer »
    expect(norm(el.querySelector('.mm__chosen')?.textContent)).toContain('Côte d’Ivoire');
    const mm = el.querySelector<HTMLButtonElement>('[data-method="MOBILE_MONEY"]')!;
    expect(norm(mm.textContent)).toContain(
      // MTN MoMo fermé à l'encaissement chez le partenaire : absent
      'Côte d’Ivoire · Moov Money, Orange Money, Wave',
    );
    expect(norm(mm.textContent)).toContain('XOF');
    mm.click();
    await settle();
    expect(el.querySelector('[data-network="wave_ci"]')).not.toBeNull();
    // « Retour » ramène au moyen, « Changer » du pays ramène à l'étape 1
    [...el.querySelectorAll('button')].find((b) => norm(b.textContent) === 'Retour')!.click();
    await settle();
    expect(el.querySelector('[data-method="CARD"]')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('.mm__chosen button')!.click();
    await settle();
    expect(norm(el.querySelector('.cs__trigger')?.textContent)).toBe('Côte d’Ivoire+225');
  });

  it('vers mobile money dans un autre pays (D47) : pays d’abord, puis bénéficiaire', async () => {
    const { el, pickCountry } = await setup('WITHDRAWAL', true, { abroad: true });
    expect(norm(el.querySelector('.mm__stepper')?.textContent)).toBe(
      'PaysBénéficiaireVérificationEnvoi',
    );
    expect(norm(el.querySelector('h2')?.textContent)).toBe('Vers quel pays envoyez-vous ?');
    await pickCountry('CI');
    // Envois : MTN MoMo ouvert dans ce sens
    expect(
      [...el.querySelectorAll('[data-network]')].map((b) => b.getAttribute('data-network')),
    ).toEqual(['moov_ci', 'mtn_ci', 'orange_ci', 'wave_ci']);
    // Envoi : seulement les portefeuilles que le client possède
    expect(
      [...el.querySelectorAll('[data-wallet]')].map((w) => w.getAttribute('data-wallet')),
    ).toEqual(['CDF', 'USD']);
    expect(
      el.querySelector('[data-wallet][aria-pressed="true"]')?.getAttribute('data-wallet'),
    ).toBe('USD');
  });

  it('rubrique Crypto money : montant en dollars directement, sans pays ni moyen', async () => {
    const { el } = await setup('DEPOSIT', true, { hosted: true, abroad: true, method: 'CRYPTO' });
    expect(el.querySelector('h1')?.textContent).toBe('Ajouter de l’argent en crypto');
    expect(norm(el.querySelector('.mm__stepper')?.textContent)).toBe('MontantVérificationPaiement');
    expect(el.querySelector('[data-method]')).toBeNull();
    expect(el.querySelector('.cs__trigger')).toBeNull();
    expect(norm(el.querySelector('label[for="mm-amount"]')?.textContent)).toBe('Montant ($)');
    expect(el.querySelector('#mm-phone')).toBeNull();
  });

  it('rubrique Crypto money : crypto non activée chez le partenaire, service indisponible', async () => {
    const { el } = await setup('DEPOSIT', true, { method: 'CRYPTO' });
    expect(norm(el.textContent)).toContain(
      'Le dépôt en crypto n’est pas disponible pour le moment.',
    );
    expect(el.querySelector('#mm-amount')).toBeNull();
  });

  it('rubrique Mobile money : pays puis numéro, sans carte ni crypto', async () => {
    const { el, pickCountry } = await setup('DEPOSIT', true, {
      hosted: true,
      abroad: true,
      method: 'MOBILE_MONEY',
    });
    expect(el.querySelector('h1')?.textContent).toBe('Ajouter de l’argent par mobile money');
    expect(norm(el.querySelector('.mm__stepper')?.textContent)).toBe(
      'PaysMontantVérificationPaiement',
    );
    await pickCountry('CI');
    expect(el.querySelector('[data-method]')).toBeNull();
    expect(el.querySelector('#mm-phone')).not.toBeNull();
  });
});
