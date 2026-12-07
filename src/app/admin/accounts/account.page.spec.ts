import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { AccountDetailDto, PermissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { AccountPage } from './account.page';

function detail(over: Partial<AccountDetailDto> = {}): AccountDetailDto {
  return {
    id: 'a1',
    type: 'CLIENT',
    displayName: 'Jonathan Kasongo',
    firstName: 'Jonathan',
    lastName: 'Kasongo',
    businessName: null,
    phone: '+243814452010',
    email: 'j.kasongo@mail.cd',
    birthDate: '1991-03-14',
    address: 'Av. de la Libération',
    commune: 'Gombe',
    city: 'Kinshasa',
    status: 'ACTIVE',
    blockReason: null,
    blockedAt: null,
    kycLevel: 2,
    kycPending: false,
    openKyc: null,
    pinResetRequired: false,
    activated: true,
    activatedAt: '2026-09-12T17:30:00.000Z',
    activationCodeExpiresAt: null,
    pinLockedUntil: null,
    createdAt: '2026-09-12T17:21:00.000Z',
    createdBy: null,
    photo: { url: '/api/files/kyc/selfie.jpg?x=1', source: 'KYC' },
    lastLoginAt: null,
    kyc: {
      level: 2,
      idTypeLabel: "Carte d'électeur",
      idNumberMasked: '•••• 4821',
      approvedAt: '2026-09-14T10:02:00.000Z',
      approvedBy: 'M. Lukusa',
      documents: [{ kind: 'ID_FRONT', label: 'Pièce recto', url: '/api/files/kyc/a.jpg?x=1' }],
    },
    kycSubmissions: [],
    limits: [
      {
        currency: 'CDF',
        kind: 'FIAT',
        name: 'Franc congolais',
        symbol: 'FC',
        logoUrl: null,
        decimals: 2,
        perTransaction: null,
        perDay: '5000000',
        maxBalance: null,
      },
      {
        currency: 'USD',
        kind: 'FIAT',
        name: 'Dollar américain',
        symbol: '$',
        logoUrl: '/api/public/currencies/USD/logo?v=abc',
        decimals: 2,
        perTransaction: null,
        perDay: null,
        maxBalance: null,
      },
    ],
    history: [
      {
        id: 'h1',
        createdAt: '2026-10-02T14:40:00.000Z',
        action: 'ACCOUNT_PIN_RESET',
        actionLabel: 'Code PIN réinitialisé',
        detail: 'À la demande du client',
        author: 'D. Kalala',
      },
    ],
    notes: [],
    ...over,
  };
}

async function setup(permissions: PermissionKey[] = ['ACCOUNTS:VIEW', 'ACCOUNTS:EDIT']) {
  const open = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ id: 'a1' }) } },
      },
      { provide: Dialog, useValue: { open } },
    ],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
  const fixture = TestBed.createComponent(AccountPage);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  await fixture.whenStable();
  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === label,
    );
  return { fixture, http, el, settle, open, button };
}

describe('AccountPage', () => {
  it('affiche la fiche de la maquette : badges, identité, KYC, plafonds, historique', async () => {
    const { http, el, settle, button } = await setup();
    http.expectOne('/api/admin/accounts/a1').flush(detail());
    await settle();

    expect(el.querySelector('nav[aria-label="Fil d\'Ariane"]')?.textContent).toMatch(
      /^Comptes clients\s*\/\s*Jonathan Kasongo$/,
    );
    expect(el.querySelector('h1')?.textContent).toContain('Jonathan Kasongo');
    const badges = [...el.querySelectorAll('.profile__badges kp-badge')].map((b) =>
      b.textContent?.trim(),
    );
    expect(badges).toEqual(['Client', 'Actif', 'KYC niveau 2']);

    expect(el.textContent).toContain('+243 81 445 2010');
    expect(el.textContent).toContain('14/03/1991');
    expect(el.textContent).toContain("Carte d'électeur");
    expect(el.textContent).toContain('Av. de la Libération, Gombe, Kinshasa');
    expect(el.textContent).toContain('Dossier validé le 14/09/2026 par M. Lukusa.');
    // Bandeau profil : photo (selfie KYC), coordonnées
    expect(el.querySelector('.profile kp-avatar img')?.getAttribute('src')).toBe(
      '/api/files/kyc/selfie.jpg?x=1',
    );
    expect(el.querySelector('.profile__photo-caption')?.textContent).toContain(
      'Selfie du dossier KYC',
    );
    expect(el.querySelector('.profile__facts')?.textContent).toContain('j.kasongo@mail.cd');
    expect(el.querySelector('.kyc-docs img')?.getAttribute('src')).toBe('/api/files/kyc/a.jpg?x=1');
    // Plafonds : une ligne par devise, avec son logo
    expect(el.querySelector('#limits-title')?.textContent).toContain('Plafonds du niveau 2');
    const rows = [...el.querySelectorAll('.limits tbody tr')];
    expect(rows.map((r) => r.querySelector('strong')?.textContent)).toEqual(['CDF', 'USD']);
    expect(rows[0]!.querySelectorAll('td')[1]!.textContent).toMatch(/5\s000\s000 FC/);
    expect(rows[1]!.textContent).toContain('À définir');
    expect(rows[1]!.querySelector('kp-currency-logo img')?.getAttribute('src')).toBe(
      '/api/public/currencies/USD/logo?v=abc',
    );

    const history = [...el.querySelectorAll('.timeline__item')].map((i) =>
      i.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(history[0]).toContain('Code PIN réinitialisé — À la demande du client');
    expect(history[0]).toContain('D. Kalala · 02/10/2026 15:40');
    // La création depuis l'application mobile complète l'historique
    expect(history[1]).toContain('Compte créé');
    expect(history[1]).toContain('Le titulaire · 12/09/2026 18:21');

    expect(button('Bloquer le compte')).toBeTruthy();
    expect(button('Envoyer un SMS')?.disabled).toBe(true);
    http.verify();
  });

  it('tous les dossiers KYC (D37) et pièces dans la visionneuse', async () => {
    const { http, el, settle, open } = await setup(['ACCOUNTS:VIEW', 'KYC:VIEW']);
    http.expectOne('/api/admin/accounts/a1').flush(
      detail({
        kycSubmissions: [
          {
            id: 'k3',
            status: 'PENDING',
            requestedLevel: 2,
            requestLabel: 'niveau 2 demandé',
            submittedAt: '2026-12-01T10:00:00.000Z',
            reviewedAt: null,
            reviewedBy: null,
            reasonLabel: null,
          },
          {
            id: 'k1',
            status: 'REJECTED',
            requestedLevel: 1,
            requestLabel: 'niveau 1 demandé',
            submittedAt: '2026-11-19T10:00:00.000Z',
            reviewedAt: '2026-11-20T10:00:00.000Z',
            reviewedBy: 'Awa Kanku',
            reasonLabel: 'Photo illisible',
          },
        ],
      }),
    );
    await settle();

    const items = [...el.querySelectorAll('.kyc-files__item')].map((i) =>
      i.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(el.querySelector('.kyc-files__title')?.textContent).toContain('Dossiers déposés (2)');
    expect(items[0]).toContain('Niveau 2 demandé · déposé le 01/12/2026');
    expect(items[0]).toContain('En attente de décision');
    expect(items[1]).toContain('Refusé le 20/11/2026 par Awa Kanku · motif : photo illisible');
    const link = el.querySelector<HTMLAnchorElement>('.kyc-files__link')!;
    expect(link.getAttribute('href')).toBe('/admin/kyc?dossier=k3&statut=PENDING');

    el.querySelector<HTMLButtonElement>('.kyc-docs__item')!.click();
    expect(open).toHaveBeenCalledTimes(1);
    const config = open.mock.calls[0]![1] as {
      data: { owner: string; index: number; documents: unknown[] };
      panelClass: string[];
    };
    expect(config.data).toMatchObject({ owner: 'Jonathan Kasongo', index: 0 });
    expect(config.data.documents).toHaveLength(1);
    expect(config.panelClass).toContain('kp-dialog-panel--viewer');
  });

  it('sans « Validation KYC : voir » : liste des dossiers sans lien', async () => {
    const { http, el, settle } = await setup(['ACCOUNTS:VIEW']);
    http.expectOne('/api/admin/accounts/a1').flush(
      detail({
        kyc: { ...detail().kyc!, documents: null },
        kycSubmissions: [
          {
            id: 'k1',
            status: 'APPROVED',
            requestedLevel: 2,
            requestLabel: 'niveau 2 demandé',
            submittedAt: '2026-09-12T10:00:00.000Z',
            reviewedAt: '2026-09-14T10:02:00.000Z',
            reviewedBy: 'M. Lukusa',
            reasonLabel: null,
          },
        ],
      }),
    );
    await settle();
    expect(el.querySelector('.kyc-files__item')?.textContent).toContain(
      'Validé le 14/09/2026 par M. Lukusa',
    );
    expect(el.querySelector('.kyc-files__link')).toBeNull();
  });

  it('compte bloqué : bandeau avec le motif et bouton « Débloquer »', async () => {
    const { http, el, settle, button } = await setup();
    http.expectOne('/api/admin/accounts/a1').flush(
      detail({
        status: 'BLOCKED',
        blockReason: 'Fraude suspectée',
        blockedAt: '2026-11-30T09:00:00.000Z',
      }),
    );
    await settle();
    expect(el.querySelector('.fiche__blocked')?.textContent).toContain('Motif : Fraude suspectée');
    expect(button('Débloquer le compte')).toBeTruthy();
    expect(button('Bloquer le compte')).toBeUndefined();
  });

  it('espace web à activer : badge, état et code d’activation (D43)', async () => {
    const { http, el, settle, open, button } = await setup();
    http.expectOne('/api/admin/accounts/a1').flush(
      detail({
        activated: false,
        activatedAt: null,
        activationCodeExpiresAt: '2026-12-14T10:00:00.000Z',
      }),
    );
    await settle();
    const badges = [...el.querySelectorAll('.profile__badges kp-badge')].map((b) =>
      b.textContent?.trim(),
    );
    expect(badges).toContain('À activer');
    expect(el.querySelector('.profile__facts')?.textContent).toContain(
      'À activer · code remis, valable jusqu’au 14/12/2026',
    );

    open.mockReturnValue({ closed: of(true) });
    button('Code d’activation')!.click();
    await settle();
    expect(open.mock.calls[0]![1].data).toEqual({
      accountId: 'a1',
      accountName: 'Jonathan Kasongo',
      phone: '+243814452010',
      activated: false,
    });
    http.expectOne('/api/admin/accounts/a1').flush(detail());
    await settle();
    expect(el.querySelector('.profile__facts')?.textContent).toContain('Activé le 12/09/2026');
  });

  it('lecture seule : ni actions ni ajout de note', async () => {
    const { http, el, settle, button } = await setup(['ACCOUNTS:VIEW']);
    http.expectOne('/api/admin/accounts/a1').flush(detail());
    await settle();
    expect(button('Bloquer le compte')).toBeUndefined();
    expect(button('Réinitialiser le code PIN')).toBeUndefined();
    expect(button('Code d’activation')).toBeUndefined();
    expect(el.querySelector('#note')).toBeNull();
  });

  it('bloque via la fenêtre puis recharge la fiche', async () => {
    const { http, settle, open, button } = await setup();
    http.expectOne('/api/admin/accounts/a1').flush(detail());
    await settle();
    open.mockReturnValue({ closed: of('Compte bloqué.') });
    button('Bloquer le compte')!.click();
    await settle();
    expect(open.mock.calls[0]![1].data).toEqual({
      action: 'block',
      accountId: 'a1',
      accountName: 'Jonathan Kasongo',
    });
    http.expectOne('/api/admin/accounts/a1').flush(detail({ status: 'BLOCKED' }));
  });

  it('ajoute une note interne', async () => {
    const { http, el, settle, button } = await setup();
    http.expectOne('/api/admin/accounts/a1').flush(detail());
    await settle();
    expect(el.textContent).toContain('Aucune note pour ce compte.');
    const textarea = el.querySelector<HTMLTextAreaElement>('#note')!;
    textarea.value = '  Appelé ce jour.  ';
    textarea.dispatchEvent(new Event('input'));
    await settle();
    button('Ajouter la note')!.click();
    await settle();
    const req = http.expectOne('/api/admin/accounts/a1/notes');
    expect(req.request.body).toEqual({ body: 'Appelé ce jour.' });
    req.flush({
      id: 'n1',
      body: 'Appelé ce jour.',
      createdAt: new Date().toISOString(),
      author: 'T. Admin',
    });
    await settle();
    http.expectOne('/api/admin/accounts/a1').flush(
      detail({
        notes: [
          {
            id: 'n1',
            body: 'Appelé ce jour.',
            createdAt: '2026-12-03T08:00:00.000Z',
            author: 'T. Admin',
          },
        ],
      }),
    );
    await settle();
    expect(el.querySelector('.notes__body')?.textContent).toBe('Appelé ce jour.');
    expect(textarea.value).toBe('');
  });

  it('compte introuvable', async () => {
    const { http, el, settle } = await setup();
    http
      .expectOne('/api/admin/accounts/a1')
      .flush(
        { error: { code: 'NOT_FOUND', message: 'Introuvable.' } },
        { status: 404, statusText: 'Not Found' },
      );
    await settle();
    expect(el.textContent).toContain('Ce compte est introuvable.');
  });

  it('sans photo : initiales ; téléverse une photo puis recharge la fiche', async () => {
    const { http, el, settle, button } = await setup();
    http.expectOne('/api/admin/accounts/a1').flush(detail({ photo: null }));
    await settle();
    expect(el.querySelector('.profile kp-avatar')?.textContent?.trim()).toBe('JK');
    expect(el.querySelector('.profile__photo-caption')?.textContent).toContain('Pas de photo');

    const input = el.querySelector<HTMLInputElement>('#photo-input')!;
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'photo.jpg', {
      type: 'image/jpeg',
    });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
    const req = http.expectOne('/api/admin/accounts/a1/photo');
    expect(req.request.method).toBe('PUT');
    expect(req.request.headers.get('Content-Type')).toBe('image/jpeg');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    http
      .expectOne('/api/admin/accounts/a1')
      .flush(detail({ photo: { url: '/api/files/comptes/photos/a1.jpg?x=1', source: 'UPLOAD' } }));
    await settle();
    expect(el.querySelector('.profile kp-avatar img')?.getAttribute('src')).toBe(
      '/api/files/comptes/photos/a1.jpg?x=1',
    );

    // « Retirer la photo » : retour au selfie KYC
    button('Retirer la photo')!.click();
    await settle();
    const del = http.expectOne('/api/admin/accounts/a1/photo');
    expect(del.request.method).toBe('DELETE');
    del.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    http.expectOne('/api/admin/accounts/a1').flush(detail());
    http.verify();
  });

  it('marchand : logo en carré, « Ajouter un logo », « Retirer le logo » (D40)', async () => {
    const { http, el, settle, button } = await setup();
    http
      .expectOne('/api/admin/accounts/a1')
      .flush(detail({ type: 'MERCHANT', displayName: 'Pharmacie Lumière', photo: null }));
    await settle();
    expect(el.querySelector('.profile kp-avatar')?.classList).toContain('is-logo');
    expect(el.querySelector('.profile__photo-edit')?.getAttribute('title')).toBe('Ajouter un logo');
    expect(el.querySelector('.profile__photo-caption')?.textContent).toContain('Pas de logo');

    TestBed.resetTestingModule();
    const again = await setup();
    again.http.expectOne('/api/admin/accounts/a1').flush(
      detail({
        type: 'MERCHANT',
        displayName: 'Pharmacie Lumière',
        photo: { url: '/api/files/comptes/photos/a1.png?x=1', source: 'UPLOAD' },
      }),
    );
    await again.settle();
    expect(again.el.querySelector('.profile kp-avatar img')?.getAttribute('alt')).toBe(
      'Logo de Pharmacie Lumière',
    );
    expect(again.el.querySelector('.profile__photo-caption')?.textContent).toContain(
      'Logo téléversé',
    );
    expect(again.button('Retirer le logo')).toBeDefined();
    void button;
  });

  it('lecture seule : ni changement de photo ni retrait', async () => {
    const { http, el, settle } = await setup(['ACCOUNTS:VIEW']);
    http
      .expectOne('/api/admin/accounts/a1')
      .flush(detail({ photo: { url: '/api/files/x.jpg', source: 'UPLOAD' } }));
    await settle();
    expect(el.querySelector('#photo-input')).toBeNull();
    expect(el.textContent).not.toContain('Retirer la photo');
  });
});
