import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CurrencyDialog } from './currency.dialog';
import type { CurrencyDialogData } from './currency.dialog';

async function setup(data: CurrencyDialogData) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(CurrencyDialog);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  const type = async (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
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

const USD = {
  code: 'USD',
  name: 'Dollar américain',
  symbol: '$',
  isDefault: false,
  isActive: true,
};

describe('CurrencyDialog', () => {
  it('ajoute une devise : code en majuscules, nom et symbole', async () => {
    const { el, http, close, settle, type, submit } = await setup({ mode: 'create' });
    expect(el.querySelector('h2')?.textContent).toContain('Ajouter une devise');
    await type('#cur-code', 'eu1r');
    expect(el.querySelector<HTMLInputElement>('#cur-code')!.value).toBe('EUR');
    await type('#cur-name', 'Euro');
    await type('#cur-symbol', '€');
    await submit();

    const req = http.expectOne('/api/admin/settings/currencies');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ code: 'EUR', name: 'Euro', symbol: '€' });
    req.flush(null, { status: 201, statusText: 'Created' });
    await settle();
    expect(close).toHaveBeenCalledWith('Devise EUR ajoutée. Ses frais et plafonds sont à définir.');
  });

  it('refuse un code incomplet sans appeler l’API', async () => {
    const { el, http, type, submit } = await setup({ mode: 'create' });
    await type('#cur-code', 'EU');
    await type('#cur-name', 'Euro');
    await type('#cur-symbol', '€');
    await submit();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('3 lettres');
    http.verify();
  });

  it('modifie : affiche l’ancienne valeur et n’envoie que les changements', async () => {
    const { el, http, close, settle, type, submit } = await setup({
      mode: 'edit',
      currency: USD,
    });
    expect(el.querySelector('#cur-code')).toBeNull();
    await type('#cur-name', 'Dollar US');
    expect(el.querySelector('#cur-name-before')?.textContent).toBe('Avant : Dollar américain');
    await submit();
    const req = http.expectOne('/api/admin/settings/currencies/USD');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ name: 'Dollar US' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(close).toHaveBeenCalledWith('Devise USD modifiée.');
  });

  it('désactive une devise, avec un avertissement', async () => {
    const { el, http, close, settle, submit } = await setup({ mode: 'edit', currency: USD });
    const active = el.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    active.click();
    await settle();
    expect(el.textContent).toContain('disparaît de la grille de frais');
    await submit();
    const req = http.expectOne('/api/admin/settings/currencies/USD');
    expect(req.request.body).toEqual({ isActive: false });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(close).toHaveBeenCalledWith('Devise USD désactivée.');
  });

  it('la devise par défaut ne propose pas la désactivation', async () => {
    const { el } = await setup({
      mode: 'edit',
      currency: {
        code: 'CDF',
        name: 'Franc congolais',
        symbol: 'FC',
        isDefault: true,
        isActive: true,
      },
    });
    expect(el.querySelector('input[type="checkbox"]')).toBeNull();
    expect(el.textContent).toContain('elle reste toujours active');
  });
});
