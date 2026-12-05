import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Type } from '@angular/core';
import { AccountActionDialog } from './account-action.dialog';
import type { AccountActionData } from './account-action.dialog';
import { CreateAccountDialog } from './create-account.dialog';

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
    expect(close).toHaveBeenCalledWith('new-id');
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
