import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { PermissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { ROLE_IDS, makeAdmin, makeMe, makeRoles } from '../../testing/fixtures';
import { AdminsPage } from './admins.page';

async function setup(
  permissions: PermissionKey[] = ['ADMINS:VIEW', 'ADMINS:EDIT', 'ADMINS:DELETE'],
  queryParams: Record<string, string> = {},
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
      },
    ],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
  const fixture = TestBed.createComponent(AdminsPage);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  await fixture.whenStable();
  return { fixture, http, el, settle };
}

const soon = new Date(Date.now() + 20 * 60_000).toISOString();

describe('AdminsPage', () => {
  it('liste les administrateurs avec statut, blocage et validité de l’invitation', async () => {
    const { http, el, settle } = await setup();
    http.expectOne('/api/admin/roles').flush(makeRoles());
    http.expectOne('/api/admin/admins').flush([
      makeAdmin({ lockedUntil: soon }),
      makeAdmin({
        id: 'b',
        firstName: 'Nadine',
        lastName: 'Mbala',
        email: 'n.mbala@kinpay.cd',
        status: 'INVITED',
        lastActiveAt: null,
        lastLoginAt: null,
        invitationExpiresAt: '2020-01-01T00:00:00.000Z',
        canDelete: true,
      }),
    ]);
    await settle();

    const rows = [...el.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('Mireille KABEYA');
    expect(rows[0]!.textContent).toContain('m.kabeya@kinpay.cd');
    expect(rows[0]!.textContent).toContain('Actif');
    expect(rows[0]!.textContent).toMatch(/Bloqué jusqu'à \d{2}:\d{2}/);
    expect(rows[1]!.textContent).toContain('Invitation envoyée');
    expect(rows[1]!.querySelector('.admins__hint--danger')?.textContent).toBe('Invitation expirée');
    expect(el.textContent).toContain('2 administrateurs');

    const manage = rows[0]!.querySelector('button')!;
    expect(manage.textContent?.trim()).toBe('Gérer');
    expect(manage.getAttribute('aria-label')).toBe('Gérer Mireille KABEYA');
    expect(el.querySelector('kp-page-header button')?.textContent).toContain(
      'Inviter un administrateur',
    );
    http.verify();
  });

  it('en lecture seule : ni invitation ni gestion, seulement « Voir »', async () => {
    const { http, el, settle } = await setup(['ADMINS:VIEW']);
    http.expectOne('/api/admin/roles').flush(makeRoles());
    http.expectOne('/api/admin/admins').flush([makeAdmin()]);
    await settle();
    expect(el.querySelector('.page-header__actions > button')).toBeNull();
    expect(el.querySelector('tbody button')?.textContent?.trim()).toBe('Voir');
  });

  it('filtre par rôle (présélectionné depuis l’écran Rôles), statut et recherche', async () => {
    const { http, el, settle } = await setup(undefined, { role: ROLE_IDS.support });
    http.expectOne('/api/admin/roles').flush(makeRoles());
    const first = http.expectOne((r) => r.url === '/api/admin/admins');
    expect(first.request.params.get('roleId')).toBe(ROLE_IDS.support);
    first.flush([]);
    await settle();

    const status = el.querySelector<HTMLSelectElement>('#adm-status')!;
    status.value = 'DISABLED';
    status.dispatchEvent(new Event('change'));
    await settle();
    const byStatus = http.expectOne((r) => r.url === '/api/admin/admins');
    expect(byStatus.request.params.get('status')).toBe('DISABLED');
    byStatus.flush([]);

    const search = el.querySelector<HTMLInputElement>('#adm-q')!;
    search.value = 'kab';
    search.dispatchEvent(new Event('input'));
    await new Promise((r) => setTimeout(r, 350));
    const bySearch = http.expectOne((r) => r.url === '/api/admin/admins');
    expect(bySearch.request.params.get('q')).toBe('kab');
    expect(bySearch.request.params.get('roleId')).toBe(ROLE_IDS.support);
    bySearch.flush([]);
    await settle();

    expect(el.querySelector('.table__empty')?.textContent).toContain(
      'Aucun administrateur pour ces filtres.',
    );
  });
});

describe('AdminsPage : e-mail non parti (D37)', () => {
  async function setupWithDialog(result: unknown) {
    const open = vi.fn().mockReturnValue({ closed: of(result) });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
        { provide: Dialog, useValue: { open } },
      ],
    });
    TestBed.inject(AuthStore).setMe(makeMe({}, ['ADMINS:VIEW', 'ADMINS:EDIT']));
    const fixture = TestBed.createComponent(AdminsPage);
    const http = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    };
    await fixture.whenStable();
    http.expectOne('/api/admin/roles').flush(makeRoles());
    http.expectOne('/api/admin/admins').flush([makeAdmin()]);
    await settle();
    const button = (label: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
        b.textContent?.trim().startsWith(label),
      )!;
    return { http, settle, button };
  }

  it('invitation enregistrée mais e-mail non parti : alerte, puis liste rechargée', async () => {
    const { http, settle, button } = await setupWithDialog({
      ...makeAdmin({ email: 'nadine@kinpay.cd', status: 'INVITED' }),
      emailSent: false,
    });
    button('+ Inviter un administrateur').click();
    await settle();
    expect(TestBed.inject(SnackbarService).current()).toMatchObject({
      kind: 'error',
      text: expect.stringContaining("l'e-mail n'a pas pu partir vers nadine@kinpay.cd"),
    });
    http.expectOne('/api/admin/admins').flush([]);
  });

  it('« Gérer » : l’alerte de la fenêtre est affichée telle quelle', async () => {
    const { http, settle, button } = await setupWithDialog({ alert: 'Le lien n’a pas pu partir.' });
    button('Gérer').click();
    await settle();
    expect(TestBed.inject(SnackbarService).current()).toMatchObject({
      kind: 'error',
      text: 'Le lien n’a pas pu partir.',
    });
    http.expectOne('/api/admin/admins').flush([]);
  });
});
