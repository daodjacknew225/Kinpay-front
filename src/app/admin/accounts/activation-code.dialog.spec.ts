import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ActivationCodeDialog } from './activation-code.dialog';
import type { ActivationCodeData } from './activation-code.dialog';

async function setup(data: Partial<ActivationCodeData> = {}) {
  const close = vi.fn();
  const ref = { close, disableClose: false };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: DIALOG_DATA,
        useValue: {
          accountId: 'a1',
          accountName: 'Grâce Mbuyi',
          phone: '+243812345678',
          activated: false,
          ...data,
        },
      },
      { provide: DialogRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(ActivationCodeDialog);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes(label),
    );
  return { fixture, el, close, ref, button, http: TestBed.inject(HttpTestingController) };
}

describe('ActivationCodeDialog (D43)', () => {
  it('rappelle le contrôle d’identité, génère le code et l’affiche une seule fois', async () => {
    const { fixture, el, button, http, close, ref } = await setup();
    expect(el.textContent).toContain('Contrôlez d’abord la pièce d’identité');
    expect(el.textContent).toContain('activer son espace web');

    button('Générer le code')!.click();
    await fixture.whenStable();
    http
      .expectOne((r) => r.method === 'POST' && r.url === '/api/admin/accounts/a1/activation-code')
      .flush({ code: '04821937', expiresAt: '2026-12-14T10:00:00.000Z' });
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();

    expect(el.querySelector('.ac__code')?.textContent).toBe('0482 1937');
    expect(el.textContent).toContain('+243 81 234 5678');
    expect(ref.disableClose).toBe(true);
    button('J’ai remis le code')!.click();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('code PIN oublié : le texte l’explique', async () => {
    const { el } = await setup({ activated: true });
    expect(el.textContent).toContain('a oublié son code PIN');
  });
});
