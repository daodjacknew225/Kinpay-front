import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { AccountListItemDto, AccountListResponse, WalletDto } from '../../domain';
import { CashOperationDialog } from './cash-operation.dialog';
import type { CashOperationData } from './cash-operation.dialog';

/** Texte sans espaces insécables (format des nombres en français). */
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

const WALLETS: WalletDto[] = [
  { currency: 'CDF', symbol: 'FC', decimals: 2, balance: '5000', currencyActive: true },
  { currency: 'USD', symbol: '$', decimals: 2, balance: '0', currencyActive: true },
];

function item(over: Partial<AccountListItemDto>): AccountListItemDto {
  return {
    id: 'x',
    type: 'AGENT',
    displayName: 'X',
    email: null,
    phone: '+243810000001',
    kycLevel: 2,
    kycPending: false,
    status: 'ACTIVE',
    createdAt: '2026-12-01T10:00:00.000Z',
    photoUrl: null,
    activated: true,
    ...over,
  };
}

const list = (items: AccountListItemDto[]): AccountListResponse => ({
  items,
  page: 1,
  pageSize: 6,
  total: items.length,
  counts: { CLIENT: 0, AGENT: 0, MERCHANT: 0 },
});

const CLIENT = {
  id: 'c1',
  displayName: 'Ilunga Grace',
  type: 'CLIENT' as const,
  status: 'ACTIVE' as const,
  kycLevel: 1,
};

async function setup(data: CashOperationData) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(CashOperationDialog);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const settle = async (ms = 0) => {
    await new Promise((r) => setTimeout(r, ms));
    await fixture.whenStable();
  };
  const type = async (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const select = async (selector: string, value: string) => {
    const s = el.querySelector<HTMLSelectElement>(selector)!;
    s.value = value;
    s.dispatchEvent(new Event('change'));
    await settle();
  };
  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => norm(b.textContent) === label,
    );
  const accounts = (type: string): TestRequest =>
    http.expectOne((r) => r.url === '/api/admin/accounts' && r.params.get('type') === type);
  return { el, http, close, settle, type, select, button, accounts };
}

describe('CashOperationDialog', () => {
  it('dépôt chez un agent : agent éligible, frais affichés avant confirmation', async () => {
    const { el, http, close, settle, type, button, accounts } = await setup({
      direction: 'IN',
      account: CLIENT,
    });
    http.expectOne('/api/admin/accounts/c1/wallets').flush({ wallets: WALLETS, recent: [] });
    await settle();
    accounts('AGENT').flush(
      list([
        item({ id: 'ag1', displayName: 'Mbala Joseph', kycLevel: 1 }),
        item({ id: 'ag2', displayName: 'Kabila Marie' }),
      ]),
    );
    await settle();
    expect(norm(el.querySelector('kp-dialog-shell')?.textContent)).toContain('Ajouter de l’argent');
    const agents = [...el.querySelectorAll<HTMLButtonElement>('.ap__item')];
    expect(agents[0]!.disabled).toBe(true);
    expect(norm(agents[0]!.textContent)).toContain('KYC 2 requis');

    button('Enregistrer le dépôt')!.click();
    await settle();
    expect(norm(el.textContent)).toContain('Choisissez l’agent.');
    http.expectNone('/api/admin/transactions/deposits');

    agents[1]!.click();
    await settle();
    expect(norm(el.querySelector('.co__picked')?.textContent)).toContain('Agent : Kabila Marie');
    await type('#co-amount', '3 000');
    await settle(350);
    const quote = http.expectOne((r) => r.url === '/api/admin/transactions/fee-quote');
    expect(quote.request.params.get('type')).toBe('DEPOSIT');
    expect(quote.request.params.get('channel')).toBe('AGENT');
    expect(quote.request.params.get('amount')).toBe('3000');
    quote.flush({ fee: '30', accountAmount: '2970' });
    await settle();
    expect(norm(el.querySelector('.co__fee')?.textContent)).toBe(
      'Frais : 30 FC · Crédité au compte : 2 970 FC',
    );

    button('Enregistrer le dépôt')!.click();
    await settle();
    const req = http.expectOne('/api/admin/transactions/deposits');
    expect(req.request.body).toMatchObject({
      accountId: 'c1',
      channel: 'AGENT',
      agentId: 'ag2',
      currency: 'CDF',
      amount: '3000',
    });
    expect(req.request.body.externalRef).toBeUndefined();
    expect(req.request.body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    req.flush({ id: 't1', reference: 'KP-20261207-000001' });
    await settle();
    expect(norm(close.mock.calls[0]![0])).toBe(
      'KP-20261207-000001 : dépôt de 3 000 FC pour Ilunga Grace.',
    );
  });

  it('retrait mobile money : opérateur et référence obligatoires', async () => {
    const { el, http, close, settle, type, select, button, accounts } = await setup({
      direction: 'OUT',
      account: CLIENT,
    });
    http.expectOne('/api/admin/accounts/c1/wallets').flush({ wallets: WALLETS, recent: [] });
    await settle();
    accounts('AGENT').flush(list([]));
    button('Mobile money')!.click();
    await settle();
    expect(norm(el.textContent)).toContain('KinPay envoie l’argent');
    await type('#co-amount', '1000');
    button('Enregistrer le retrait')!.click();
    await settle();
    expect(norm(el.textContent)).toContain('Choisissez l’opérateur.');
    expect(norm(el.textContent)).toContain('Indiquez la référence');

    await select('#co-operator', 'ORANGE_MONEY');
    await type('#co-ref', 'OM-12345');
    await settle(350);
    http
      .expectOne((r) => r.url === '/api/admin/transactions/fee-quote')
      .flush({ fee: '100', accountAmount: '1100' });
    await settle();
    expect(norm(el.querySelector('.co__fee')?.textContent)).toBe(
      'Frais : 100 FC · Débité du compte : 1 100 FC',
    );
    button('Enregistrer le retrait')!.click();
    await settle();
    const req = http.expectOne('/api/admin/transactions/withdrawals');
    expect(req.request.body).toMatchObject({
      accountId: 'c1',
      channel: 'MOBILE_MONEY',
      operator: 'ORANGE_MONEY',
      externalRef: 'OM-12345',
      amount: '1000',
    });
    expect(req.request.body.agentId).toBeUndefined();
    req.flush({ id: 't2', reference: 'KP-20261207-000002' });
    await settle();
    expect(norm(close.mock.calls[0]![0])).toBe(
      'KP-20261207-000002 : retrait de 1 000 FC pour Ilunga Grace.',
    );
  });

  it('depuis l’écran Transactions : choix du compte, un agent est approvisionné ou rembourse', async () => {
    const { el, http, close, settle, type, button, accounts } = await setup({ direction: 'OUT' });
    await settle();
    accounts('CLIENT').flush(list([item({ id: 'c9', type: 'CLIENT', displayName: 'Client' })]));
    await settle();
    button('Agents')!.click();
    await settle();
    accounts('AGENT').flush(
      list([item({ id: 'ag3', displayName: 'Agent bloqué', status: 'BLOCKED', kycLevel: 1 })]),
    );
    await settle();
    // Retrait d'un agent : possible même s'il est bloqué
    const agent = el.querySelector<HTMLButtonElement>('.ap__item')!;
    expect(agent.disabled).toBe(false);
    agent.click();
    await settle();
    http.expectOne('/api/admin/accounts/ag3/wallets').flush({ wallets: WALLETS, recent: [] });
    await settle();
    expect(norm(el.textContent)).toContain('KinPay remet du liquide à l’agent');
    expect(el.querySelector('#co-channel-label')).toBeNull();

    await type('#co-amount', '400');
    await settle(350);
    http.expectNone((r) => r.url === '/api/admin/transactions/fee-quote');
    await type('#co-ref', 'RECU-9');
    button('Enregistrer le retrait')!.click();
    await settle();
    const req = http.expectOne('/api/admin/transactions/agent-defunding');
    expect(req.request.body).toMatchObject({
      agentId: 'ag3',
      amount: '400',
      externalRef: 'RECU-9',
    });
    req.flush({ id: 't3', reference: 'KP-20261207-000003' });
    await settle();
    expect(norm(close.mock.calls[0]![0])).toBe(
      'KP-20261207-000003 : retrait de 400 FC remis à Agent bloqué.',
    );
  });

  it('agent de niveau KYC 1 : approvisionnement refusé avec l’explication', async () => {
    const { el, http, settle, button } = await setup({
      direction: 'IN',
      account: { ...CLIENT, id: 'ag1', type: 'AGENT', kycLevel: 1 },
    });
    http.expectOne('/api/admin/accounts/ag1/wallets').flush({ wallets: WALLETS, recent: [] });
    await settle();
    expect(norm(el.querySelector('[role="alert"]')?.textContent)).toContain('niveau KYC 2');
    expect(button('Approvisionner')).toBeUndefined();
  });

  it('client bloqué : aucune opération', async () => {
    const { el, http, settle, button } = await setup({
      direction: 'IN',
      account: { ...CLIENT, status: 'BLOCKED' },
    });
    http.expectOne('/api/admin/accounts/c1/wallets').flush({ wallets: WALLETS, recent: [] });
    await settle();
    expect(norm(el.querySelector('[role="alert"]')?.textContent)).toContain('Ce compte est bloqué');
    expect(button('Enregistrer le dépôt')).toBeUndefined();
  });

  it('mobile money « Via SasPay » (D45) : numéro, opérateur détecté, CDF seulement, sans référence', async () => {
    const { el, http, close, settle, type, button, accounts } = await setup({
      direction: 'IN',
      account: { ...CLIENT, phone: '+243991234567' },
    });
    http
      .expectOne('/api/admin/transactions/mobile-money/availability')
      .flush({ enabled: true, currency: 'CDF', operators: [], testMaxAmount: null });
    http.expectOne('/api/admin/accounts/c1/wallets').flush({ wallets: WALLETS, recent: [] });
    await settle();
    accounts('AGENT').flush(list([]));
    button('Mobile money')!.click();
    await settle();
    expect(button('Via SasPay')?.getAttribute('aria-pressed')).toBe('true');
    expect(norm(el.textContent)).toContain('demande de paiement est envoyée sur le téléphone');
    expect(el.querySelector<HTMLInputElement>('#co-phone')!.value).toBe('+243 99 123 4567');
    expect(el.querySelector<HTMLSelectElement>('#co-operator')!.value).toBe('AIRTEL_MONEY');
    expect([...el.querySelectorAll('#co-currency option')].map((o) => o.textContent)).toEqual([
      'CDF',
    ]);
    expect(el.querySelector('#co-ref')).toBeNull();
    // Opérateurs pris en charge par SasPay, Africell compris (15/12/2026)
    expect(
      [...el.querySelectorAll<HTMLOptionElement>('#co-operator option')].map((o) => o.value),
    ).toEqual(['', 'MPESA', 'ORANGE_MONEY', 'AIRTEL_MONEY', 'AFRICELL_MONEY']);

    await type('#co-amount', '5000');
    await settle(350);
    http
      .expectOne((r) => r.url === '/api/admin/transactions/fee-quote')
      .flush({ fee: '50', accountAmount: '4950' });
    await settle();
    button('Envoyer la demande')!.click();
    await settle();
    const req = http.expectOne('/api/admin/transactions/mobile-money/deposits');
    expect(req.request.body).toMatchObject({
      accountId: 'c1',
      currency: 'CDF',
      amount: '5000',
      operator: 'AIRTEL_MONEY',
      phone: '+243991234567',
    });
    req.flush({ id: 'op1', status: 'PENDING' });
    await settle();
    expect(norm(close.mock.calls[0]?.[0] as string)).toBe(
      'Dépôt de 5 000 FC pour Ilunga Grace envoyé à SasPay : en attente de confirmation.',
    );
  });

  it('mobile money : « Saisie manuelle » garde la référence de l’opérateur', async () => {
    const { el, http, settle, button, accounts } = await setup({
      direction: 'IN',
      account: CLIENT,
    });
    http
      .expectOne('/api/admin/transactions/mobile-money/availability')
      .flush({ enabled: true, currency: 'CDF', operators: [], testMaxAmount: null });
    http.expectOne('/api/admin/accounts/c1/wallets').flush({ wallets: WALLETS, recent: [] });
    await settle();
    accounts('AGENT').flush(list([]));
    button('Mobile money')!.click();
    await settle();
    button('Saisie manuelle')!.click();
    await settle();
    expect(el.querySelector('#co-phone')).toBeNull();
    expect(el.querySelector('#co-ref')).not.toBeNull();
    expect([...el.querySelectorAll('#co-currency option')].length).toBe(2);
    expect(norm(el.textContent)).toContain('indiquez la référence de l’opérateur');
  });
});
