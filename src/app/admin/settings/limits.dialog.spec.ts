import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { CurrencyDetailDto } from '../../domain';
import { LimitsDialog } from './limits.dialog';

const CDF = {
  code: 'CDF',
  kind: 'FIAT' as const,
  decimals: 2,
  logoUrl: null,
  name: 'Franc congolais',
  symbol: 'FC',
  isDefault: true,
  isActive: true,
};

function detail(): CurrencyDetailDto {
  return {
    currency: CDF,
    isReference: true,
    rate: null,
    fees: [],
    limits: ([0, 1, 2] as const).map((level) => ({
      level,
      currency: 'CDF',
      perTransaction: null,
      perDay: null,
      maxBalance: null,
      updatedAt: '2026-12-02T08:00:00.000Z',
      updatedBy: null,
    })),
  };
}

async function setup(canEdit = true) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DIALOG_DATA, useValue: { currency: CDF, canEdit } },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(LimitsDialog);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  http.expectOne('/api/admin/settings/currencies/CDF').flush(detail());
  await settle();
  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.trim().startsWith(label),
    );
  const type = async (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  return { el, http, close, settle, button, type };
}

describe('LimitsDialog', () => {
  it('récapitule puis enregistre les plafonds modifiés', async () => {
    const { el, http, close, settle, button, type } = await setup();
    expect(el.textContent).toContain('Niveau 2');
    await type('#lim-1-perDay', '500 000');
    button('Enregistrer')!.click();
    await settle();
    const recap = el.querySelector('kp-changes-table')?.textContent ?? '';
    expect(recap).toContain('Niveau 1 · Par jour');
    expect(recap).toMatch(/500\s000 FC/);
    button('Enregistrer la modification')!.click();
    await settle();
    const req = http.expectOne('/api/admin/settings/limits');
    expect(req.request.body).toEqual({
      currency: 'CDF',
      limits: [{ level: 1, perTransaction: null, perDay: '500000', maxBalance: null }],
    });
    req.flush({ changed: 1 });
    await settle();
    expect(close).toHaveBeenCalledWith('CDF : 1 plafond enregistré.');
  });

  it('refuse un plafond par transaction supérieur au plafond par jour', async () => {
    const { el, button, type, settle } = await setup();
    await type('#lim-0-perTransaction', '900');
    await type('#lim-0-perDay', '500');
    button('Enregistrer')!.click();
    await settle();
    expect(el.querySelector('#lim-0-perTransaction-error')?.textContent).toContain(
      'plafond par jour',
    );
  });

  it('en lecture seule : cases désactivées, bouton « Fermer »', async () => {
    const { el, button } = await setup(false);
    expect(el.querySelector<HTMLInputElement>('#lim-0-perDay')!.disabled).toBe(true);
    expect(button('Enregistrer')).toBeUndefined();
    expect(button('Fermer')).toBeDefined();
  });
});
