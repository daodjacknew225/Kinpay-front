import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { NfcChipDetailDto } from '../../domain';
import { ManageChipDialog } from './manage-chip.dialog';
import { makeChip as chip } from '../../testing/fixtures';
import { RegisterChipDialog } from './register-chip.dialog';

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

function detail(over: Partial<NfcChipDetailDto> = {}): NfcChipDetailDto {
  return {
    ...chip(),
    history: [
      {
        id: 'h1',
        createdAt: '2026-12-03T10:00:00.000Z',
        action: 'NFC_CHIP_REGISTERED',
        actionLabel: 'Puce NFC enregistrée',
        detail: 'Associée à Doe John',
        author: 'D. Kalala',
      },
    ],
    ...over,
  };
}

describe('RegisterChipDialog', () => {
  it('client déjà choisi : contrôle l’identifiant, puis l’enregistre normalisé', async () => {
    const { el, http, close, settle, type, button } = await setup(RegisterChipDialog, {
      account: { id: 'a1', displayName: 'Doe John', phone: '+243908080848' },
    });
    expect(el.querySelector('.rc__client')?.textContent).toContain('Doe John');
    await type('#rc-uid', '04:a2:3b');
    button('Enregistrer la puce')!.click();
    await settle();
    http.expectNone('/api/admin/nfc/chips');
    expect(el.querySelector('#rc-uid-hint')?.textContent).toContain('8, 14 ou 20 caractères');

    await type('#rc-uid', '04:a2:3b:1c:5d:6e:80');
    expect(el.querySelector('#rc-uid-hint')?.textContent).toContain(
      'Sera enregistré : 04:A2:3B:1C:5D:6E:80',
    );
    await type('#rc-label', 'Bracelet');
    button('Enregistrer la puce')!.click();
    await settle();
    const req = http.expectOne('/api/admin/nfc/chips');
    expect(req.request.body).toEqual({ accountId: 'a1', uid: '04A23B1C5D6E80', label: 'Bracelet' });
    req.flush(chip());
    await settle();
    expect(close).toHaveBeenCalledWith('Puce 04:A2:3B:1C:5D:6E:80 associée à Doe John.');
  });

  it('liste déroulante : les clients s’affichent à l’ouverture, filtre, choix au clavier', async () => {
    const { el, http, close, settle, type, button } = await setup(RegisterChipDialog, {});
    const trigger = el.querySelector<HTMLButtonElement>('#rc-client')!;
    expect(trigger.getAttribute('role')).toBe('combobox');
    expect(trigger.textContent).toContain('Choisir un client…');
    trigger.click();
    await settle();
    const first = http.expectOne((r) => r.url === '/api/admin/accounts');
    expect(first.request.params.get('type')).toBe('CLIENT');
    expect(first.request.params.get('q')).toBeNull();
    const client = (id: string, displayName: string, phone: string) => ({
      id,
      type: 'CLIENT',
      displayName,
      email: null,
      phone,
      kycLevel: 0,
      kycPending: false,
      status: 'ACTIVE',
      createdAt: '2026-12-03T10:00:00.000Z',
      photoUrl: null,
      activated: true,
    });
    first.flush({
      items: [
        client('a1', 'Doe John', '+243908080848'),
        client('a2', 'Grâce Mbuyi', '+243812345678'),
      ],
      page: 1,
      pageSize: 50,
      total: 2,
      counts: { CLIENT: 2, AGENT: 0, MERCHANT: 0 },
    });
    await settle();
    expect(el.querySelectorAll('[role="option"]')).toHaveLength(2);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // Flèche bas puis Entrée : deuxième client
    const search = el.querySelector<HTMLInputElement>('#rc-search')!;
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await settle();
    expect(el.querySelector('[role="listbox"]')).toBeNull();
    expect(trigger.textContent).toContain('Grâce Mbuyi');

    await type('#rc-uid', '04A23B1C');
    button('Enregistrer la puce')!.click();
    await settle();
    const req = http.expectOne('/api/admin/nfc/chips');
    expect(req.request.body).toMatchObject({ accountId: 'a2', uid: '04A23B1C' });
    req.flush(chip({ uid: '04A23B1C' }));
    await settle();
    expect(close).toHaveBeenCalledWith('Puce 04:A2:3B:1C associée à Grâce Mbuyi.');
  });

  it('sans client choisi : refus sans appel', async () => {
    const { http, settle, type, button } = await setup(RegisterChipDialog, {});
    await type('#rc-uid', '04A23B1C');
    button('Enregistrer la puce')!.click();
    await settle();
    http.expectNone('/api/admin/nfc/chips');
  });

  it('identifiant déjà attribué : message de l’API', async () => {
    const { http, close, settle, type, button } = await setup(RegisterChipDialog, {
      account: { id: 'a1', displayName: 'Doe John', phone: '+243908080848' },
    });
    await type('#rc-uid', '04A23B1C');
    button('Enregistrer la puce')!.click();
    await settle();
    http
      .expectOne('/api/admin/nfc/chips')
      .flush(
        { error: { code: 'NFC_UID_TAKEN', message: 'Identifiant déjà attribué.' } },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    expect(close).not.toHaveBeenCalled();
  });
});

describe('ManageChipDialog', () => {
  const data = { chipId: 'c1', canEdit: true, canViewAccounts: true };

  it('bloquer : motif obligatoire, confirmation, puis appel', async () => {
    const { el, http, close, settle, type, button } = await setup(ManageChipDialog, data);
    http.expectOne('/api/admin/nfc/chips/c1').flush(detail());
    await settle();
    expect(el.querySelector('.mc__uid')?.textContent).toBe('04:A2:3B:1C:5D:6E:80');
    expect(el.textContent).toContain('Puce NFC enregistrée');
    // Statut actif : suspendre, bloquer, désactiver ; pas réactiver ni débloquer
    expect(button('Suspendre')).toBeTruthy();
    expect(button('Réactiver')).toBeUndefined();
    expect(button('Débloquer')).toBeUndefined();

    button('Bloquer')!.click();
    await settle();
    button('Continuer')!.click();
    await settle();
    expect(el.textContent).toContain('Indiquez le motif');
    await type('#mc-reason', 'Perte déclarée au support');
    button('Continuer')!.click();
    await settle();
    expect(el.querySelector('.mc__review')?.textContent).toMatch(/Active\s*→\s*Bloquée/);
    button('Bloquer la puce')!.click();
    await settle();
    const req = http.expectOne('/api/admin/nfc/chips/c1/status');
    expect(req.request.body).toEqual({ action: 'BLOCK', reason: 'Perte déclarée au support' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(close).toHaveBeenCalledWith('04:A2:3B:1C:5D:6E:80 : Puce bloquée.');
  });

  it('modifier l’identifiant : la double saisie doit correspondre', async () => {
    const { el, http, close, settle, type, button } = await setup(ManageChipDialog, data);
    http.expectOne('/api/admin/nfc/chips/c1').flush(detail());
    await settle();
    button('Modifier l’identifiant')!.click();
    await settle();
    await type('#mc-uid', '04A23B1D');
    await type('#mc-confirmUid', '04A23B1E');
    await type('#mc-reason', 'Erreur de saisie');
    button('Continuer')!.click();
    await settle();
    expect(el.textContent).toContain('Les deux saisies ne correspondent pas.');

    await type('#mc-confirmUid', '04:a2:3b:1d');
    button('Continuer')!.click();
    await settle();
    expect(el.querySelector('.mc__review')?.textContent).toContain(
      '04:A2:3B:1C:5D:6E:80 → 04:A2:3B:1D',
    );
    button('Modifier l’identifiant')!.click();
    await settle();
    const req = http.expectOne('/api/admin/nfc/chips/c1/uid');
    expect(req.request.body).toEqual({
      uid: '04A23B1D',
      confirmUid: '04A23B1D',
      reason: 'Erreur de saisie',
    });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(close).toHaveBeenCalledWith('04:A2:3B:1C:5D:6E:80 : Identifiant modifié.');
  });

  it('puce désactivée : aucune action', async () => {
    const { el, http, settle, button } = await setup(ManageChipDialog, data);
    http.expectOne('/api/admin/nfc/chips/c1').flush(detail({ status: 'DEACTIVATED' }));
    await settle();
    expect(button('Remplacer la puce')).toBeUndefined();
    expect(el.textContent).toContain('désactivée définitivement');
  });
});
