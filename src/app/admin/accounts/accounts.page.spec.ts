import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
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
    activated: true,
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
  const params = new BehaviorSubject(convertToParamMap(queryParams));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { queryParamMap: params },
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
  return { fixture, http, el, settle, open, navigate, params };
}

const isList = (type: string) => (r: { url: string; params: { get(k: string): string | null } }) =>
  r.url === '/api/admin/accounts' && r.params.get('type') === type;

describe('AccountsPage', () => {
  it('Comptes clients : uniquement les clients, sans onglets ; tableau de la maquette', async () => {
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

    expect(el.querySelector('[role="tab"]')).toBeNull();
    expect(el.querySelector('.page-header__title')?.textContent?.trim()).toBe('Comptes clients');
    expect(el.querySelector('.page-header__subtitle')?.textContent).toBe(
      'Gestion des comptes clients',
    );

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
    expect(el.textContent).toContain('+ Créer un client');
    http.verify();
  });

  it('Agents puis Marchands (menu) : chaque écran ne montre que son type, filtres remis à zéro', async () => {
    const { http, el, settle, params } = await setup(undefined, { type: 'agents' });
    http.expectOne(isList('AGENT')).flush(page([]));
    await settle();
    expect(el.querySelector('.page-header__title')?.textContent?.trim()).toBe('Agents');
    expect(el.textContent).toContain('+ Créer un agent');
    expect(el.textContent).toContain("Aucun agent pour l'instant.");

    const status = el.querySelector<HTMLSelectElement>('#acc-status')!;
    status.value = 'BLOCKED';
    status.dispatchEvent(new Event('change'));
    await settle();
    const req = http.expectOne(isList('AGENT'));
    expect(req.request.params.get('status')).toBe('BLOCKED');
    req.flush(page([]));
    await settle();
    expect(el.textContent).toContain('Aucun agent pour ces filtres.');

    params.next(convertToParamMap({ type: 'marchands' }));
    await settle();
    const next = http.expectOne(isList('MERCHANT'));
    expect(next.request.params.get('status')).toBeNull();
    next.flush(page([item({ type: 'MERCHANT', displayName: 'Boutique Mama' })], { total: 1 }));
    await settle();
    expect(el.querySelector('.page-header__title')?.textContent?.trim()).toBe('Marchands');
    expect(el.textContent).toContain('+ Créer un marchand');
    expect(el.querySelector('.pager')?.textContent).toContain('1 à 1 sur 1 marchand');
    http.verify();
  });

  it('lecture seule : pas de bouton « Créer un client »', async () => {
    const { http, el, settle } = await setup(['ACCOUNTS:VIEW']);
    http.expectOne(isList('CLIENT')).flush(page([item()]));
    await settle();
    expect(el.textContent).not.toContain('Créer un client');
    expect(el.textContent).toContain('Exporter (CSV)');
  });

  it('après la création, ouvre la fiche du nouveau compte', async () => {
    const { http, el, settle, open, navigate } = await setup();
    http.expectOne(isList('CLIENT')).flush(page([]));
    await settle();
    open.mockReturnValue({ closed: of({ id: 'new-id', imageSaved: true }) });
    [...el.querySelectorAll<HTMLButtonElement>('kp-page-header button')]
      .find((b) => b.textContent?.includes('Créer un client'))!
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
