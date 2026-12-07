import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type {
  LedgerTransactionDto,
  LedgerTransactionListResponse,
  PermissionKey,
} from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe, makeTransaction as tx } from '../../testing/fixtures';
import { CashOperationDialog } from './cash-operation.dialog';
import { LedgerCheckDialog } from './ledger-check.dialog';
import { TransactionDetailDialog } from './transaction-detail.dialog';
import { TransactionsPage } from './transactions.page';

/** Texte sans espaces insécables (format des nombres en français). */
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

function list(items: LedgerTransactionDto[]): LedgerTransactionListResponse {
  return { items, page: 1, pageSize: 20, total: items.length };
}

async function setup(
  permissions: PermissionKey[] = ['TRANSACTIONS:VIEW', 'TRANSACTIONS:APPROVE'],
  compte?: string,
) {
  const open = vi.fn().mockReturnValue({ closed: of(undefined) });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(compte ? { compte } : {}) } },
      },
      { provide: Dialog, useValue: { open } },
    ],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(TransactionsPage);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  await fixture.whenStable();
  return { http, el, settle, open };
}

describe('TransactionsPage', () => {
  it('liste : référence, type, compte, montant signé ; ligne « Voir » ouvre le détail', async () => {
    const { http, el, settle, open } = await setup();
    http
      .expectOne((r) => r.url === '/api/admin/transactions')
      .flush(
        list([
          tx(),
          tx({
            id: 't2',
            reference: 'KP-20261206-000002',
            type: 'ADJUSTMENT',
            direction: 'DEBIT',
            amount: '300',
            externalRef: null,
            reversedBy: { id: 't3', reference: 'KP-20261206-000003' },
          }),
        ]),
      );
    await settle();
    const rows = [...el.querySelectorAll('tbody tr')];
    expect(rows[0]!.querySelector('.tx__ref')?.textContent).toBe('KP-20261206-000001');
    expect(rows[0]!.textContent).toContain('Approvisionnement d’agent');
    expect(rows[0]!.textContent).toContain('Mbala Joseph');
    expect(rows[0]!.textContent).toContain('Versement BORD-001');
    expect(norm(rows[0]!.textContent)).toContain('+ 150 000 FC');
    expect(norm(rows[1]!.textContent)).toContain('− 300 FC');
    expect(rows[1]!.textContent).toContain('Contre-passée');
    expect(el.textContent).toContain('1 à 2 sur 2 transactions');

    rows[0]!.querySelector<HTMLButtonElement>('.row-link')!.click();
    await settle();
    expect(open).toHaveBeenCalledWith(
      TransactionDetailDialog,
      expect.objectContaining({
        data: { transactionId: 't1', canReverse: true, canViewAccounts: false },
      }),
    );
  });

  it('recherche, type et dates envoyés à l’API ; liste vide explicite', async () => {
    const { http, el, settle } = await setup(['TRANSACTIONS:VIEW']);
    http.expectOne((r) => r.url === '/api/admin/transactions').flush(list([]));
    await settle();
    expect(el.textContent).toContain("Aucune transaction pour l'instant.");

    const search = el.querySelector<HTMLInputElement>('#tx-q')!;
    search.value = 'KP-20261206-000001';
    search.dispatchEvent(new Event('input'));
    await new Promise((r) => setTimeout(r, 350));
    const req = http.expectOne((r) => r.url === '/api/admin/transactions');
    expect(req.request.params.get('q')).toBe('KP-20261206-000001');
    req.flush(list([]));
    await settle();
    expect(el.textContent).toContain('Aucune transaction pour ces filtres.');

    const type = el.querySelector<HTMLSelectElement>('#tx-type')!;
    type.value = 'REVERSAL';
    type.dispatchEvent(new Event('change'));
    const from = el.querySelector<HTMLInputElement>('#tx-from')!;
    from.value = '2026-12-01';
    from.dispatchEvent(new Event('input'));
    await settle();
    const last = http.match((r) => r.url === '/api/admin/transactions').at(-1)!;
    expect(last.request.params.get('type')).toBe('REVERSAL');
    expect(last.request.params.get('from')).toBe('2026-12-01');
  });

  it('?compte= limite la liste au compte, avec un lien pour tout revoir', async () => {
    const { http, el, settle } = await setup(['TRANSACTIONS:VIEW'], 'a1');
    const req = http.expectOne((r) => r.url === '/api/admin/transactions');
    expect(req.request.params.get('accountId')).toBe('a1');
    req.flush(list([tx()]));
    await settle();
    expect(el.querySelector('.tx__scope')?.textContent).toContain('Mbala Joseph');
    el.querySelector<HTMLButtonElement>('.tx__scope .link-button')!.click();
    await settle();
    const all = http.expectOne((r) => r.url === '/api/admin/transactions');
    expect(all.request.params.has('accountId')).toBe(false);
    all.flush(list([]));
  });

  it('« Contrôle d’équilibre » ouvre la fenêtre du contrôle', async () => {
    const { http, el, settle, open } = await setup(['TRANSACTIONS:VIEW']);
    http.expectOne((r) => r.url === '/api/admin/transactions').flush(list([]));
    await settle();
    [...el.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Contrôle d’équilibre'))!
      .click();
    expect(open).toHaveBeenCalledWith(LedgerCheckDialog, expect.anything());
  });

  it('dépôts et retraits : canal, agent, frais ; boutons avec « modifier » et « Comptes : voir »', async () => {
    const { http, el, settle, open } = await setup([
      'TRANSACTIONS:VIEW',
      'TRANSACTIONS:EDIT',
      'ACCOUNTS:VIEW',
    ]);
    http
      .expectOne((r) => r.url === '/api/admin/transactions')
      .flush(
        list([
          tx({
            type: 'DEPOSIT',
            amount: '3000',
            fee: '30',
            account: { id: 'c1', displayName: 'Ilunga Grace', type: 'CLIENT' },
            channel: 'AGENT',
            agent: { id: 'a1', displayName: 'Mbala Joseph' },
            externalRef: null,
          }),
          tx({
            id: 't2',
            type: 'WITHDRAWAL',
            direction: 'DEBIT',
            amount: '1000',
            channel: 'MOBILE_MONEY',
            operator: 'MPESA',
            externalRef: 'MP-77',
          }),
        ]),
      );
    await settle();
    const rows = [...el.querySelectorAll('tbody tr')].map((r) => norm(r.textContent));
    expect(rows[0]).toContain('Chez l’agent Mbala Joseph');
    expect(rows[0]).toContain('Frais 30 FC');
    expect(rows[1]).toContain('Mobile money · M-Pesa · Réf. MP-77');

    const header = (label: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('kp-page-header button')].find(
        (b) => norm(b.textContent) === label,
      );
    header('Ajouter de l’argent')!.click();
    await settle();
    expect(open).toHaveBeenCalledWith(
      CashOperationDialog,
      expect.objectContaining({ data: { direction: 'IN' } }),
    );
    header('Faire un retrait')!.click();
    expect(open).toHaveBeenLastCalledWith(
      CashOperationDialog,
      expect.objectContaining({ data: { direction: 'OUT' } }),
    );
    TestBed.resetTestingModule();

    const ro = await setup(['TRANSACTIONS:VIEW', 'TRANSACTIONS:EDIT']);
    expect(norm(ro.el.querySelector('kp-page-header')?.textContent)).not.toContain('Ajouter');
  });
});
