import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Type } from '@angular/core';
import { AccountActionDialog } from './account-action.dialog';
import type { AccountActionData } from './account-action.dialog';
import { CreateAccountDialog, announceAccountCreated } from './create-account.dialog';

async function setup<T>(component: Type<T>, data: unknown) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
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
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle();
  };
  return { el, http, close, settle, type, submit };
}

describe('CreateAccountDialog', () => {
  it('normalise le téléphone et n’envoie que les champs remplis', async () => {
    const { el, http, close, type, submit } = await setup(CreateAccountDialog, { type: 'AGENT' });
    // Le type vient de l'écran : pas de choix du type dans la fenêtre
    expect(el.querySelector('#create-account-title')?.textContent?.trim()).toBe('Créer un agent');
    expect(el.querySelector('[role="radiogroup"]')).toBeNull();
    await type('#ca-first', 'Patrick');
    await type('#ca-last', 'Ilunga');
    await type('#ca-phone', '081 234 5678');
    expect(el.querySelector('#ca-phone-hint')?.textContent).toContain(
      'Sera enregistré : +243 81 234 5678',
    );
    await submit();
    const req = http.expectOne('/api/admin/accounts');
    expect(req.request.body).toEqual({
      type: 'AGENT',
      phone: '+243812345678',
      firstName: 'Patrick',
      lastName: 'Ilunga',
      city: 'Kinshasa',
    });
    req.flush({ id: 'new-id' }, { status: 201, statusText: 'Created' });
    await new Promise((r) => setTimeout(r));
    expect(close).toHaveBeenCalledWith({ id: 'new-id', imageSaved: true });
  });

  it('marchand : raison sociale obligatoire ; numéro invalide signalé', async () => {
    const { el, http, type, submit, settle } = await setup(CreateAccountDialog, {
      type: 'MERCHANT',
    });
    await type('#ca-phone', '+33 6 12 34 56 78');
    await submit();
    http.expectNone('/api/admin/accounts');
    expect(el.querySelector('#ca-business-error')?.textContent).toContain('raison sociale');
    expect(el.querySelector('#ca-phone-hint')?.textContent).toContain('Numéro invalide');
    expect(el.querySelector('#ca-birth')).toBeNull();
    await settle();
  });

  it('numéro déjà utilisé : message sous le champ', async () => {
    const { el, http, type, submit, settle } = await setup(CreateAccountDialog, {
      type: 'CLIENT',
    });
    await type('#ca-first', 'A');
    await type('#ca-last', 'B');
    await type('#ca-phone', '0812345678');
    await submit();
    http.expectOne('/api/admin/accounts').flush(
      {
        error: {
          code: 'PHONE_ALREADY_USED',
          message: 'Un compte utilise déjà ce numéro de téléphone.',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect(el.querySelector('#ca-phone-hint')?.textContent).toContain('déjà ce numéro');
  });
});

describe('CreateAccountDialog : photo ou logo (D40)', () => {
  const PNG = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'logo.png', {
    type: 'image/png',
  });

  // Aperçu : jsdom ne crée pas d'adresse blob:
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:apercu');
    URL.revokeObjectURL = vi.fn();
  });

  async function pick(el: HTMLElement, file: File, settle: () => Promise<void>) {
    const input = el.querySelector<HTMLInputElement>('#ca-image')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
    await settle();
  }

  it('agent : photo facultative, envoyée après la création du compte', async () => {
    const { el, http, close, type, submit, settle } = await setup(CreateAccountDialog, {
      type: 'AGENT',
    });
    expect(el.querySelector('.ca__image .field__label')?.textContent).toBe('Photo (facultatif)');
    expect(el.querySelector('label[for="ca-image"]')?.textContent?.trim()).toBe(
      'Ajouter une photo',
    );
    await pick(el, PNG, settle);
    expect(el.querySelector('.ca__image kp-avatar img')?.getAttribute('src')).toBe('blob:apercu');
    expect(el.querySelector('label[for="ca-image"]')?.textContent?.trim()).toBe('Changer la photo');

    await type('#ca-first', 'Patrick');
    await type('#ca-last', 'Ilunga');
    await type('#ca-phone', '0812345678');
    await submit();
    http
      .expectOne('/api/admin/accounts')
      .flush({ id: 'new-id' }, { status: 201, statusText: 'Created' });
    await settle();
    const up = http.expectOne('/api/admin/accounts/new-id/photo');
    expect(up.request.method).toBe('PUT');
    up.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(close).toHaveBeenCalledWith({ id: 'new-id', imageSaved: true });
  });

  it('marchand : « Logo (facultatif) » en carré ; échec de l’envoi = compte créé quand même', async () => {
    const { el, http, close, type, submit, settle } = await setup(CreateAccountDialog, {
      type: 'MERCHANT',
    });
    expect(el.querySelector('.ca__image .field__label')?.textContent).toBe('Logo (facultatif)');
    expect(el.querySelector('.ca__image kp-avatar')?.classList).toContain('is-logo');
    await pick(el, PNG, settle);
    await type('#ca-business', 'Pharmacie Lumière');
    await type('#ca-phone', '0812345678');
    await submit();
    http
      .expectOne('/api/admin/accounts')
      .flush({ id: 'shop' }, { status: 201, statusText: 'Created' });
    await settle();
    http
      .expectOne('/api/admin/accounts/shop/photo')
      .flush(
        { error: { code: 'ACCOUNT_PHOTO_INVALID', message: 'Photo refusée' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await settle();
    expect(close).toHaveBeenCalledWith({ id: 'shop', imageSaved: false });
  });

  it('format refusé : message sous le champ, rien n’est retenu', async () => {
    const { el, settle } = await setup(CreateAccountDialog, { type: 'CLIENT' });
    await pick(el, new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }), settle);
    expect(el.querySelector('#ca-image-hint')?.textContent).toContain('Format non pris en charge');
    expect(el.querySelector('.ca__image kp-avatar img')).toBeNull();
  });
});

describe('announceAccountCreated', () => {
  it('réussite, ou compte créé sans son image', () => {
    const snackbar = { success: vi.fn(), error: vi.fn() };
    announceAccountCreated(snackbar as never, 'AGENT', { id: 'x', imageSaved: true });
    expect(snackbar.success).toHaveBeenCalledWith('Compte agent créé.');
    announceAccountCreated(snackbar as never, 'MERCHANT', { id: 'x', imageSaved: false });
    expect(snackbar.error).toHaveBeenCalledWith(
      "Compte marchand créé, mais le logo n'a pas été enregistré : ajoutez-le depuis la fiche.",
    );
  });
});

describe('AccountActionDialog', () => {
  const data = (action: AccountActionData['action']): AccountActionData => ({
    action,
    accountId: 'a1',
    accountName: 'Jonathan Kasongo',
  });

  it('blocage : motif obligatoire, puis envoi', async () => {
    const { el, http, close, type, submit } = await setup(AccountActionDialog, data('block'));
    await submit();
    http.expectNone('/api/admin/accounts/a1/block');
    expect(el.querySelector('.field__error')?.textContent).toContain('motif du blocage');
    await type('#aa-reason', '  Fraude suspectée ');
    await submit();
    const req = http.expectOne('/api/admin/accounts/a1/block');
    expect(req.request.body).toEqual({ reason: 'Fraude suspectée' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await new Promise((r) => setTimeout(r));
    expect(close).toHaveBeenCalledWith('Compte bloqué.');
  });

  it('réinitialisation du PIN : commentaire facultatif', async () => {
    const { http, close, submit } = await setup(AccountActionDialog, data('reset-pin'));
    await submit();
    const req = http.expectOne('/api/admin/accounts/a1/reset-pin');
    expect(req.request.body).toEqual({ reason: undefined });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await new Promise((r) => setTimeout(r));
    expect(close).toHaveBeenCalledWith('Code PIN réinitialisé.');
  });
});
