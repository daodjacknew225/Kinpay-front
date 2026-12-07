import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type {
  AccountWalletsDto,
  LedgerCheckDto,
  LedgerTransactionDetailDto,
  PermissionKey,
  WalletDto,
} from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe, makeTransaction as tx } from '../../testing/fixtures';
import { AccountWalletsComponent } from './account-wallets.component';
import type { WalletOwner } from './account-wallets.component';
import { CashOperationDialog } from './cash-operation.dialog';
import { LedgerCheckDialog } from './ledger-check.dialog';
import { LedgerOperationDialog } from './ledger-operation.dialog';
import { TransactionDetailDialog } from './transaction-detail.dialog';
import { amountError, signedEntry } from './transactions-display';

/** Texte sans espaces insécables (format des nombres en français). */
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

const WALLETS: WalletDto[] = [
  { currency: 'CDF', symbol: 'FC', decimals: 2, balance: '1000', currencyActive: true },
  { currency: 'USD', symbol: '$', decimals: 2, balance: '12.5', currencyActive: true },
  { currency: 'EUR', symbol: '€', decimals: 2, balance: '5', currencyActive: false },
];

async function setup<T>(component: Type<T>, data: unknown) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(component);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  const type = async (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === label,
    );
  return { el, http, close, settle, type, button };
}

describe('Montants saisis', () => {
  it('contrôle le format et les décimales de la devise', () => {
    expect(amountError('', 2)).toBe('Indiquez le montant.');
    expect(amountError('12a', 2)).toMatch(/Montant invalide/);
    expect(amountError('0', 2)).toMatch(/supérieur à zéro/);
    expect(amountError('10,555', 2)).toBe('2 décimales au plus pour cette devise.');
    expect(amountError('10,5', 0)).toBe('Cette devise ne prend pas de décimales.');
    expect(amountError('150 000,50', 2)).toBeNull();
    expect(norm(signedEntry('-150000', 'CDF'))).toBe('− 150 000 FC');
    expect(norm(signedEntry('12.5', 'USD'))).toBe('+ 12,5 $');
  });
});

describe('LedgerOperationDialog', () => {
  const account = { id: 'a1', displayName: 'Mbala Joseph', type: 'AGENT' as const };

  it('ajustement : sens, motif obligatoire, décimales de la devise', async () => {
    const { el, http, close, settle, type, button } = await setup(LedgerOperationDialog, {
      account,
      wallets: WALLETS,
    });
    button('Débit')!.click();
    await settle();
    await type('#lo-amount', '10,555');
    expect(el.querySelector('#lo-amount-hint')?.textContent).toContain('2 décimales au plus');
    await type('#lo-amount', '300');
    button('Débiter le portefeuille')!.click();
    await settle();
    http.expectNone('/api/admin/transactions/adjustments');
    expect(el.querySelector('#lo-reason-hint')?.textContent).toContain('Indiquez le motif');

    await type('#lo-reason', 'Double saisie du 04/12');
    button('Débiter le portefeuille')!.click();
    await settle();
    const req = http.expectOne('/api/admin/transactions/adjustments');
    expect(req.request.body).toMatchObject({
      accountId: 'a1',
      currency: 'CDF',
      direction: 'DEBIT',
      amount: '300',
      reason: 'Double saisie du 04/12',
    });
    req.flush({ id: 't2', reference: 'KP-20261206-000002' });
    await settle();
    expect(close).toHaveBeenCalledWith('KP-20261206-000002 : débit de 300 FC enregistré.');
  });
});

function detail(over: Partial<LedgerTransactionDetailDto> = {}): LedgerTransactionDetailDto {
  return {
    ...tx(),
    entries: [
      {
        id: 'e1',
        wallet: { id: 'w1', label: 'Trésorerie KinPay', accountId: null, internalKind: 'TREASURY' },
        amount: '-150000',
        balanceAfter: '-150000',
      },
      {
        id: 'e2',
        wallet: { id: 'w2', label: 'Mbala Joseph', accountId: 'a1', internalKind: null },
        amount: '150000',
        balanceAfter: '150000',
      },
    ],
    ...over,
  };
}

describe('TransactionDetailDialog', () => {
  it('affiche les écritures puis contre-passe avec un motif', async () => {
    const { el, http, close, settle, type, button } = await setup(TransactionDetailDialog, {
      transactionId: 't1',
      canReverse: true,
      canViewAccounts: true,
    });
    http.expectOne('/api/admin/transactions/t1').flush(detail());
    await settle();
    const rows = [...el.querySelectorAll('.td__entries tbody tr')].map((r) => norm(r.textContent));
    expect(rows[0]).toContain('Trésorerie KinPay');
    expect(rows[0]).toContain('compte interne');
    expect(rows[0]).toContain('− 150 000 FC');
    expect(rows[1]).toContain('+ 150 000 FC');
    expect(el.textContent).toContain('BORD-001');

    button('Contre-passer…')!.click();
    await settle();
    button('Contre-passer')!.click();
    await settle();
    http.expectNone('/api/admin/transactions/t1/reverse');
    await type('#td-reason', 'Versement non reçu');
    button('Contre-passer')!.click();
    await settle();
    const req = http.expectOne('/api/admin/transactions/t1/reverse');
    expect(req.request.body.reason).toBe('Versement non reçu');
    req.flush({ id: 't9', reference: 'KP-20261206-000009' });
    await settle();
    expect(close).toHaveBeenCalledWith('KP-20261206-000001 contre-passée par KP-20261206-000009.');
  });

  it('pas de contre-passation sans « valider », ni d’une transaction déjà contre-passée', async () => {
    const a = await setup(TransactionDetailDialog, {
      transactionId: 't1',
      canReverse: false,
      canViewAccounts: false,
    });
    a.http.expectOne('/api/admin/transactions/t1').flush(detail());
    await a.settle();
    expect(a.button('Contre-passer…')).toBeUndefined();
    TestBed.resetTestingModule();

    const b = await setup(TransactionDetailDialog, {
      transactionId: 't1',
      canReverse: true,
      canViewAccounts: false,
    });
    b.http
      .expectOne('/api/admin/transactions/t1')
      .flush(detail({ reversedBy: { id: 't9', reference: 'KP-20261206-000009' } }));
    await b.settle();
    expect(b.button('Contre-passer…')).toBeUndefined();
    expect(b.el.textContent).toContain('KP-20261206-000009');
  });
});

describe('LedgerCheckDialog', () => {
  it('affiche le verdict et les écarts', async () => {
    const { el, http, settle } = await setup(LedgerCheckDialog, undefined);
    const result: LedgerCheckDto = {
      ok: false,
      checkedAt: '2026-12-06T10:00:00.000Z',
      currencies: [
        { currency: 'CDF', total: '10', ok: false },
        { currency: 'USD', total: '0', ok: true },
      ],
      mismatches: [
        {
          walletId: 'w2',
          label: 'Mbala Joseph',
          currency: 'CDF',
          balance: '90',
          entriesTotal: '100',
        },
      ],
      unbalancedTransactions: [],
    };
    http.expectOne('/api/admin/transactions/ledger-check').flush(result);
    await settle();
    expect(el.querySelector('.lc__verdict')?.textContent).toContain('Écart détecté');
    expect(el.textContent).toContain('Mbala Joseph · CDF');
    expect(norm(el.textContent)).toContain('90 FC au lieu de 100 FC');
  });
});

describe('AccountWalletsComponent', () => {
  async function render(permissions: PermissionKey[], owner: Partial<WalletOwner> = {}) {
    const open = vi.fn().mockReturnValue({ closed: of('KP-20261206-000001 : ok') });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Dialog, useValue: { open } },
      ],
    });
    TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
    const fixture = TestBed.createComponent(AccountWalletsComponent);
    fixture.componentRef.setInput('account', {
      id: 'a1',
      displayName: 'Mbala Joseph',
      type: 'AGENT',
      status: 'ACTIVE',
      kycLevel: 2,
      ...owner,
    });
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    await fixture.whenStable();
    const http = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    };
    const data: AccountWalletsDto = { wallets: WALLETS, recent: [tx()] };
    http.expectOne('/api/admin/accounts/a1/wallets').flush(data);
    await settle();
    const button = (label: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === label,
      );
    return { el, open, changed, button, settle };
  }

  it('soldes par devise, dernières transactions, ajouter de l’argent, retirer, ajuster', async () => {
    const { el, open, changed, button, settle } = await render([
      'TRANSACTIONS:VIEW',
      'TRANSACTIONS:EDIT',
      'TRANSACTIONS:APPROVE',
    ]);
    const balances = [...el.querySelectorAll('.aw__balance')].map((b) =>
      [...b.children].map((c) => norm(c.textContent)).join(' | '),
    );
    expect(balances).toEqual(['CDF | 1 000 FC', 'USD | 12,5 $', 'EUR | 5 € | Devise désactivée']);
    expect(norm(el.querySelector('.aw__tx')?.textContent)).toContain('+ 150 000 FC');
    expect(el.querySelector('a.link-button')?.getAttribute('href')).toBe(
      '/admin/transactions?compte=a1',
    );

    button('Ajouter de l’argent')!.click();
    await settle();
    expect(open).toHaveBeenCalledWith(
      CashOperationDialog,
      expect.objectContaining({
        data: expect.objectContaining({
          direction: 'IN',
          account: expect.objectContaining({ id: 'a1' }),
        }),
      }),
    );
    expect(changed).toHaveBeenCalled();
    button('Faire un retrait')!.click();
    await settle();
    expect(open).toHaveBeenLastCalledWith(
      CashOperationDialog,
      expect.objectContaining({ data: expect.objectContaining({ direction: 'OUT' }) }),
    );
    button('Ajuster')!.click();
    await settle();
    expect(open).toHaveBeenLastCalledWith(LedgerOperationDialog, expect.anything());
  });

  it('agent de niveau KYC 1 : approvisionnement grisé avec l’explication ; lecture seule sans bouton', async () => {
    const a = await render(['TRANSACTIONS:VIEW', 'TRANSACTIONS:EDIT'], { kycLevel: 1 });
    expect(a.button('Ajouter de l’argent')!.disabled).toBe(true);
    expect(a.button('Faire un retrait')!.disabled).toBe(false);
    expect(a.el.querySelector('.aw__hint')?.textContent).toContain('niveau KYC 2');
    expect(a.button('Ajuster')).toBeUndefined();
    TestBed.resetTestingModule();

    const b = await render(['TRANSACTIONS:VIEW'], { type: 'CLIENT' });
    expect(b.button('Ajouter de l’argent')).toBeUndefined();
    expect(b.button('Ajuster')).toBeUndefined();
    TestBed.resetTestingModule();

    const c = await render(['TRANSACTIONS:VIEW', 'TRANSACTIONS:EDIT'], {
      type: 'CLIENT',
      status: 'BLOCKED',
    });
    expect(c.button('Ajouter de l’argent')!.disabled).toBe(true);
    expect(c.button('Faire un retrait')!.disabled).toBe(true);
    expect(c.el.querySelector('.aw__hint')?.textContent).toContain('aucune opération');
  });
});
