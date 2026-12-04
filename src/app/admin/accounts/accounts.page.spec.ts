import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { AccountListItemDto, AccountListResponse, PermissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { AccountsPage } from './accounts.page';

function item(over: Partial<AccountListItemDto> = {}): AccountListItemDto {
  return {
    id: 'a1',
    type: 'CLIENT',
    displayName: 'Jonathan Kasongo',
    email: 'j.kasongo@mail.cd',
    phone: '+243814452010',
    kycLevel: 2,
    kycPending: false,
    status: 'ACTIVE',
    createdAt: '2026-09-12T10:00:00.000Z',
    photoUrl: '/api/files/comptes/photos/a1.jpg?x=1',
    ...over,
  };
}

function page(items: AccountListItemDto[], over: Partial<AccountListResponse> = {}) {
  return {
    items,
    page: 1,
    pageSize: 20,
    total: items.length,
    counts: { CLIENT: 1248, AGENT: 42, MERCHANT: 87 },
    ...over,
  } satisfies AccountListResponse;
}

async function setup(
  permissions: PermissionKey[] = ['ACCOUNTS:VIEW', 'ACCOUNTS:EDIT'],
  queryParams: Record<string, string> = {},
) {
  const open = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
      },
      { provide: Dialog, useValue: { open } },
    ],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(AccountsPage);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  await fixture.whenStable();
  return { fixture, http, el, settle, open, navigate };
}

const isList = (type: string) => (r: { url: string; params: { get(k: string): string | null } }) =>
  r.url === '/api/admin/accounts' && r.params.get('type') === type;

describe('AccountsPage', () => {
  it('affiche les onglets avec compteurs et le tableau de la maquette', async () => {
    const { http, el, settle } = await setup();
    http.expectOne(isList('CLIENT')).flush(
      page(
        [
          item(),
          item({
            id: 'a2',
            displayName: 'Grâce Mbuyi',
            email: null,
            kycLevel: 0,
            kycPending: true,
            photoUrl: null,
          }),
          item({ id: 'a3', displayName: 'Didier Mukendi', status: 'BLOCKED', kycLevel: 1 }),
        ],
        { total: 1248 },
      ),
    );
    await settle();

    const tabs = [...el.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Clients 1 248',
      'Agents 42',
      'Marchands 87',
    ]);
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');

    const rows = [...el.querySelectorAll('tbody tr')];
    expect(rows[0]!.textContent).toContain('Jonathan Kasongo');
    expect(rows[0]!.textContent).toContain('+243 81 445 2010');
    expect(rows[0]!.textContent).toContain('Niveau 2');
    expect(rows[1]!.textContent).toContain('Sans e-mail');
    // Photo, sinon initiales
    expect(rows[0]!.querySelector('kp-avatar img')?.getAttribute('src')).toBe(
      '/api/files/comptes/photos/a1.jpg?x=1',
    );
    expect(rows[1]!.querySelector('kp-avatar')?.textContent?.trim()).toBe('GM');
    expect(rows[1]!.textContent).toContain('En attente');
    expect(rows[2]!.textContent).toContain('Bloqué');
    // Un seul lien par ligne, étendu à toute la ligne (classe row-link)
    expect(rows[0]!.classList).toContain('accounts__row');
    const links = rows[0]!.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]!.classList).toContain('row-link');
    expect(links[0]!.textContent?.trim()).toBe('Voir la fiche');
    expect(links[0]!.getAttribute('href')).toBe('/admin/comptes/a1');
    expect(el.querySelector('.pager')?.textContent).toMatch(/1 à 3 sur 1\s248 clients/);
    expect(el.textContent).toContain('+ Créer un compte');
    http.verify();
  });

  it('ouvre l’onglet de l’adresse, change d’onglet et applique les filtres', async () => {
    const { http, el, settle, navigate } = await setup(undefined, { type: 'agents' });
    http.expectOne(isList('AGENT')).flush(page([]));
    await settle();
    expect(el.querySelector('[aria-selected="true"]')?.textContent).toContain('Agents');

    el.querySelector<HTMLButtonElement>('#tab-MERCHANT')!.click();
    await settle();
    http.expectOne(isList('MERCHANT')).flush(page([]));
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { type: 'marchands' },
      replaceUrl: true,
    });

    const status = el.querySelector<HTMLSelectElement>('#acc-status')!;
    status.value = 'BLOCKED';
    status.dispatchEvent(new Event('change'));
    await settle();
    const req = http.expectOne(isList('MERCHANT'));
    expect(req.request.params.get('status')).toBe('BLOCKED');
    req.flush(page([]));
    await settle();
    expect(el.textContent).toContain('Aucun compte pour ces filtres.');
    http.verify();
  });

  it('lecture seule : pas de bouton « Créer un compte »', async () => {
    const { http, el, settle } = await setup(['ACCOUNTS:VIEW']);
    http.expectOne(isList('CLIENT')).flush(page([item()]));
    await settle();
    expect(el.textContent).not.toContain('Créer un compte');
    expect(el.textContent).toContain('Exporter (CSV)');
  });

  it('après la création, ouvre la fiche du nouveau compte', async () => {
    const { http, el, settle, open, navigate } = await setup();
    http.expectOne(isList('CLIENT')).flush(page([]));
    await settle();
    open.mockReturnValue({ closed: of('new-id') });
    [...el.querySelectorAll<HTMLButtonElement>('kp-page-header button')]
      .find((b) => b.textContent?.includes('Créer un compte'))!
      .click();
    await settle();
    expect(open.mock.calls[0]![1].data).toEqual({ type: 'CLIENT' });
    expect(navigate).toHaveBeenCalledWith(['/admin/comptes', 'new-id']);
  });
});

describe('AccountsPage : recherche reçue dans l’adresse', () => {
  it('reprend « q » (champ « Rechercher un compte » du tableau de bord)', async () => {
    const { http, el, settle } = await setup(undefined, { q: '0812' });
    const req = http.expectOne(isList('CLIENT'));
    expect(req.request.params.get('q')).toBe('0812');
    req.flush(page([item()]));
    await settle();
    expect(el.querySelector<HTMLInputElement>('#acc-q')?.value).toBe('0812');
  });
});
