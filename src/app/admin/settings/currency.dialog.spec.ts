import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SnackbarService } from '../../shared/ui/snackbar.service';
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
  kind: 'FIAT' as const,
  decimals: 2,
  logoUrl: null,
  name: 'Dollar américain',
  symbol: '$',
  isDefault: false,
  isActive: true,
};

/** Fichier choisi dans le champ « Logo » (l'input file est masqué, déclenché par son libellé). */
function pickFile(el: HTMLElement, file: File): void {
  const input = el.querySelector<HTMLInputElement>('#cur-logo')!;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
}

describe('CurrencyDialog', () => {
  beforeAll(() => {
    // jsdom ne fournit pas les adresses d'aperçu des fichiers
    URL.createObjectURL ??= () => 'blob:apercu';
    URL.revokeObjectURL ??= () => undefined;
  });

  it('ajoute une monnaie : code ISO en majuscules, 2 décimales par défaut', async () => {
    const { el, http, close, settle, type, submit } = await setup({ mode: 'create', kind: 'FIAT' });
    expect(el.querySelector('h2')?.textContent).toContain('Ajouter une monnaie');
    await type('#cur-code', 'eu1r');
    expect(el.querySelector<HTMLInputElement>('#cur-code')!.value).toBe('EUR');
    expect(
      el.querySelector<HTMLSelectElement>('#cur-decimals')!.selectedOptions[0]?.textContent?.trim(),
    ).toBe('2');
    await type('#cur-name', 'Euro');
    await type('#cur-symbol', '€');
    await submit();

    const req = http.expectOne('/api/admin/settings/currencies');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      kind: 'FIAT',
      code: 'EUR',
      name: 'Euro',
      symbol: '€',
      decimals: 2,
    });
    req.flush(null, { status: 201, statusText: 'Created' });
    await settle();
    expect(close).toHaveBeenCalledWith(
      'Monnaie EUR ajoutée. Ses frais et plafonds sont à définir.',
    );
  });

  it('ajoute une crypto avec son logo : code alphanumérique, 8 décimales, puis envoi du logo', async () => {
    const { el, http, close, settle, type, submit } = await setup({
      mode: 'create',
      kind: 'CRYPTO',
    });
    expect(el.querySelector('h2')?.textContent).toContain('Ajouter une cryptomonnaie');
    await type('#cur-code', 'usdt');
    expect(el.querySelector<HTMLInputElement>('#cur-code')!.value).toBe('USDT');
    expect(
      el.querySelector<HTMLSelectElement>('#cur-decimals')!.selectedOptions[0]?.textContent?.trim(),
    ).toBe('8');
    await type('#cur-name', 'Tether');
    await type('#cur-symbol', 'USDT');
    const logo = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'usdt.svg', {
      type: 'image/svg+xml',
    });
    pickFile(el, logo);
    await settle();
    expect(el.textContent).toContain('Retirer le logo');
    await submit();

    const create = http.expectOne('/api/admin/settings/currencies');
    expect(create.request.body).toMatchObject({ kind: 'CRYPTO', code: 'USDT', decimals: 8 });
    create.flush(null, { status: 201, statusText: 'Created' });
    await settle();
    const upload = http.expectOne('/api/admin/settings/currencies/USDT/logo');
    expect(upload.request.method).toBe('PUT');
    expect(upload.request.body).toBe(logo);
    expect(upload.request.headers.get('Content-Type')).toBe('image/svg+xml');
    upload.flush({});
    await settle();
    expect(close).toHaveBeenCalledWith(
      'Cryptomonnaie USDT ajoutée. Ses frais et plafonds sont à définir.',
    );
  });

  it('refuse un logo trop lourd ou d’un format non pris en charge', async () => {
    const { el, settle } = await setup({ mode: 'create', kind: 'FIAT' });
    pickFile(el, new File(['GIF89a'], 'logo.gif', { type: 'image/gif' }));
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toContain('Format non pris en charge');
    pickFile(el, new File([new Uint8Array(201 * 1024)], 'gros.png', { type: 'image/png' }));
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toContain('200 Ko');
    expect(el.textContent).not.toContain('Retirer le logo');
  });

  it('refuse un code de monnaie incomplet sans appeler l’API', async () => {
    const { http, type, submit } = await setup({ mode: 'create', kind: 'FIAT' });
    await type('#cur-code', 'EU');
    await type('#cur-name', 'Euro');
    await type('#cur-symbol', '€');
    await submit();
    expect(TestBed.inject(SnackbarService).current()?.text).toContain('3 lettres');
    expect(TestBed.inject(SnackbarService).current()?.kind).toBe('error');
    http.verify();
  });

  it('modifie : affiche l’ancienne valeur et n’envoie que les changements', async () => {
    const { el, http, close, settle, type, submit } = await setup({
      mode: 'edit',
      currency: USD,
    });
    expect(el.querySelector('#cur-code')).toBeNull();
    expect(el.querySelector('#cur-decimals')).toBeNull();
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

  it('modifie : retire le logo existant', async () => {
    const { el, http, close, settle, submit } = await setup({
      mode: 'edit',
      currency: { ...USD, logoUrl: '/api/public/currencies/USD/logo?v=abc' },
    });
    expect(el.querySelector('kp-currency-logo img')?.getAttribute('src')).toBe(
      '/api/public/currencies/USD/logo?v=abc',
    );
    [...el.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.trim() === 'Retirer le logo')!
      .click();
    await settle();
    expect(el.querySelector('kp-currency-logo img')).toBeNull();
    await submit();
    const req = http.expectOne('/api/admin/settings/currencies/USD/logo');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(close).toHaveBeenCalledWith('Devise USD modifiée.');
  });

  it("ne propose plus l'état (interrupteur sur la carte)", async () => {
    const { el } = await setup({ mode: 'edit', currency: USD });
    expect(el.querySelector('input[type="checkbox"]')).toBeNull();
    expect(el.textContent).toContain('interrupteur de sa carte');
  });
});
