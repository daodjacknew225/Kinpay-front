import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  AdminVirtualCardDto,
  CardSettingsDto,
  PermissionKey,
  VirtualCardListResponse,
} from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { VirtualCardsPage } from './virtual-cards.page';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

const SETTINGS: CardSettingsDto = {
  enabled: false,
  multipleCards: false,
  minFundAmount: '5',
  configured: true,
  sandbox: true,
  issuerCosts: { issue: { fixed: '2.5', percent: '2' }, funding: { fixed: '1.5', percent: '2' } },
  mainBalance: '120.5',
  cardsBalance: '40',
  activeCards: 2,
  pendingOperations: 1,
};

const CARD: AdminVirtualCardDto = {
  id: 'card-1',
  status: 'PENDING',
  holderName: 'Jean Mukendi',
  brand: null,
  last4: null,
  expiry: null,
  balance: '0',
  currency: 'USD',
  balanceCheckedAt: null,
  statusReason: null,
  createdAt: '2026-12-17T09:00:00Z',
  activatedAt: null,
  terminatedAt: null,
  pendingOperation: null,
  account: { id: 'acc-1', name: 'Jean Mukendi', phone: '+243810000001' },
  providerId: null,
  holderStatus: 'APPROVED',
  operations: [
    {
      id: 'op-1',
      cardId: 'card-1',
      kind: 'ISSUE',
      status: 'PENDING',
      cardAmount: '10',
      currency: 'USD',
      amount: '10',
      fee: '1',
      accountAmount: '11',
      rate: '1',
      failureReason: null,
      transactionRef: 'KP-1',
      createdAt: '2026-12-17T09:00:00Z',
      completedAt: null,
      submittedAt: '2026-12-17T09:00:01Z',
      providerRef: null,
      createdBy: null,
    },
  ],
};

const list = (items: AdminVirtualCardDto[], toResolve = 0): VirtualCardListResponse => ({
  items,
  page: 1,
  pageSize: 20,
  total: items.length,
  counts: { PENDING: items.length, ACTIVE: 2, FROZEN: 0, TERMINATED: 1, FAILED: 0 },
  toResolve,
});

const http = () => TestBed.inject(HttpTestingController);
async function stable() {
  await new Promise((r) => setTimeout(r));
  await TestBed.inject(ApplicationRef).whenStable();
}

async function setup(permissions: PermissionKey[]) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
  const fixture = TestBed.createComponent(VirtualCardsPage);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('Console : cartes virtuelles (D51)', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((e) => (e.innerHTML = ''));
  });

  it('réglages (Modules) : état ZiiroPay, ouverture du service et minimums', async () => {
    const el = await setup(['TRANSACTIONS:VIEW', 'MODULES:VIEW', 'MODULES:EDIT']);
    http().expectOne('/api/admin/settings/virtual-cards').flush(SETTINGS);
    http()
      .expectOne((r) => r.url === '/api/admin/transactions/virtual-cards')
      .flush(list([]));
    await stable();
    // Pas de mention du mode test dans la console (demande du porteur, 22/12/2026)
    expect(el.querySelector('[data-sandbox]')).toBeNull();
    expect(el.querySelector('[data-not-configured]')).toBeNull();
    // Pastilles d'état : ZiiroPay connecté (solde lu), service fermé
    expect(norm(el.querySelector('[data-issuer]')?.textContent)).toBe('Émetteur : connecté');
    expect(norm(el.querySelector('[data-service]')?.textContent)).toBe('Service fermé');
    // À régulariser en évidence dès qu'il y en a
    expect(el.querySelector('[data-to-resolve]')?.classList).toContain('tile--alert');
    expect(el.querySelector('[data-fees-link]')).toBeNull();
    expect(norm(el.querySelector('[data-empty]')?.textContent)).toContain(
      'Aucune carte pour l’instant',
    );
    const save = el.querySelector<HTMLButtonElement>('[data-save]')!;
    expect(save.disabled).toBe(true);
    expect(norm(el.querySelector('[data-save-state]')?.textContent)).toBe('Réglages à jour');

    // Plus de minimum pour l'activation : la carte est créée vide (22/12/2026)
    expect(el.querySelector('#vcs-min-issue')).toBeNull();
    el.querySelector<HTMLInputElement>('[data-enabled]')!.click();
    const min = el.querySelector<HTMLInputElement>('#vcs-min-fund')!;
    min.value = '10';
    min.dispatchEvent(new Event('input'));
    await stable();
    expect(save.disabled).toBe(false);
    expect(norm(el.querySelector('[data-save-state]')?.textContent)).toBe(
      'Modifications non enregistrées',
    );
    // Annuler revient aux valeurs enregistrées
    el.querySelector<HTMLButtonElement>('[data-reset]')!.click();
    await stable();
    expect(el.querySelector<HTMLInputElement>('#vcs-min-fund')!.value).toBe('5');
    expect(save.disabled).toBe(true);

    el.querySelector<HTMLInputElement>('[data-enabled]')!.click();
    min.value = '10';
    min.dispatchEvent(new Event('input'));
    await stable();
    save.click();
    await stable();
    const put = http().expectOne(
      (r) => r.method === 'PUT' && r.url === '/api/admin/settings/virtual-cards',
    );
    expect(put.request.body).toEqual({
      enabled: true,
      multipleCards: false,
      minFundAmount: '10',
    });
    put.flush({ ...SETTINGS, enabled: true, minFundAmount: '10' });
    await stable();
    expect(save.disabled).toBe(true);
    expect(norm(el.querySelector('[data-service]')?.textContent)).toBe('Service ouvert');
  });

  it('ZiiroPay injoignable (solde illisible) ; lien vers les frais avec « Frais »', async () => {
    const el = await setup(['TRANSACTIONS:VIEW', 'MODULES:VIEW', 'FEES:VIEW']);
    http()
      .expectOne('/api/admin/settings/virtual-cards')
      .flush({ ...SETTINGS, mainBalance: null });
    http()
      .expectOne((r) => r.url === '/api/admin/transactions/virtual-cards')
      .flush(list([]));
    await stable();
    expect(norm(el.querySelector('[data-issuer]')?.textContent)).toBe('Émetteur : injoignable');
    expect(el.querySelector('[data-fees-link]')?.getAttribute('href')).toBe('/admin/parametres');
    expect(el.querySelector('[data-save]')).toBeNull();
  });

  it('sans « Modules » : pas de réglages ; filtre « À régulariser »', async () => {
    const el = await setup(['TRANSACTIONS:VIEW']);
    http().expectNone('/api/admin/settings/virtual-cards');
    http()
      .expectOne((r) => r.url === '/api/admin/transactions/virtual-cards')
      .flush(list([CARD], 1));
    await stable();
    expect(el.querySelector('.vcs__settings')).toBeNull();
    expect(norm(el.querySelector('tbody')?.textContent)).toContain('Jean Mukendi');
    // Compteurs sur les filtres
    const chips = [...el.querySelectorAll('.chip')].map((c) => norm(c.textContent));
    expect(chips.slice(0, 4)).toEqual([
      'Toutes 4',
      'À régulariser 1',
      'En cours de création 1',
      'Active 2',
    ]);
    expect(norm(el.querySelector('#vcs-list-title + .vcs__lead')?.textContent)).toBe(
      '4 cartes · 1 à régulariser',
    );

    el.querySelector<HTMLButtonElement>('[data-pending-filter]')!.click();
    await stable();
    const req = http().expectOne((r) => r.url === '/api/admin/transactions/virtual-cards');
    expect(req.request.params.get('pending')).toBe('true');
    req.flush(list([]));
  });

  it('détail : régulariser une création réussie chez ZiiroPay (card_id obligatoire)', async () => {
    const el = await setup(['TRANSACTIONS:VIEW', 'TRANSACTIONS:EDIT', 'TRANSACTIONS:APPROVE']);
    http()
      .expectOne((r) => r.url === '/api/admin/transactions/virtual-cards')
      .flush(list([CARD]));
    await stable();
    el.querySelector<HTMLButtonElement>('tbody .row-link')!.click();
    await stable();
    http().expectOne('/api/admin/transactions/virtual-cards/card-1').flush(CARD);
    await stable();
    const dlg = document.querySelector('kp-card-detail-dialog')!;
    expect(dlg.querySelector('[data-terminate]')).toBeNull();
    dlg.querySelector<HTMLButtonElement>('[data-resolve]')!.click();
    await stable();

    dlg.querySelector<HTMLInputElement>('input[value="SUCCESS"]')!.click();
    await stable();
    const reason = dlg.querySelector<HTMLTextAreaElement>('#cd-reason')!;
    reason.value = 'Carte visible sur le tableau de bord ZiiroPay';
    reason.dispatchEvent(new Event('input'));
    dlg.querySelector<HTMLButtonElement>('[data-confirm]')!.click();
    await stable();
    expect(norm(dlg.querySelector('[role="alert"]')?.textContent)).toContain('identifiant');

    const id = dlg.querySelector<HTMLInputElement>('#cd-provider')!;
    id.value = 'zp-card-123456';
    id.dispatchEvent(new Event('input'));
    dlg.querySelector<HTMLButtonElement>('[data-confirm]')!.click();
    await stable();
    const post = http().expectOne('/api/admin/transactions/virtual-card-operations/op-1/resolve');
    expect(post.request.body).toEqual({
      outcome: 'SUCCESS',
      reason: 'Carte visible sur le tableau de bord ZiiroPay',
      providerCardId: 'zp-card-123456',
    });
    post.flush({
      ...CARD,
      status: 'ACTIVE',
      providerId: 'zp-card-123456',
      last4: '4242',
      operations: [{ ...CARD.operations[0]!, status: 'SUCCESS' }],
    });
    await stable();
    expect(dlg.querySelector('[data-resolve]')).toBeNull();
    expect(dlg.querySelector('[data-freeze]')).not.toBeNull();
    expect(dlg.querySelector('[data-terminate]')).not.toBeNull();
  });
});
