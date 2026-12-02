import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FEE_OPERATIONS } from '../../domain';
import type { CurrencyDetailDto } from '../../domain';
import { RatesFeesDialog } from './rates-fees.dialog';
import type { RatesFeesData } from './rates-fees.dialog';

const USD = {
  code: 'USD',
  name: 'Dollar américain',
  symbol: '$',
  isDefault: false,
  isActive: true,
};
const AT = '2026-12-02T08:00:00.000Z';

function detail(): CurrencyDetailDto {
  return {
    currency: USD,
    isReference: false,
    rate: {
      current: {
        base: 'USD',
        quote: 'CDF',
        buy: '2850',
        sell: '2900',
        source: 'MANUAL',
        createdAt: AT,
        createdBy: 'Chadrack KALUME',
      },
      history: [],
    },
    fees: FEE_OPERATIONS.map((operation) => ({
      operation,
      currency: 'USD',
      fixed: null,
      percent: null,
      min: null,
      max: null,
      payer: operation === 'P2P_TRANSFER' ? 'SENDER' : 'CLIENT',
      updatedAt: AT,
      updatedBy: null,
    })),
    limits: [],
  };
}

async function setup(overrides: Partial<RatesFeesData> = {}) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: DIALOG_DATA,
        useValue: { currency: USD, canEditRate: true, canEditFees: true, ...overrides },
      },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(RatesFeesDialog);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  http.expectOne('/api/admin/settings/currencies/USD').flush(detail());
  await settle();
  const market = http.expectOne('/api/admin/settings/currencies/USD/market-rate');
  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.trim().startsWith(label),
    )!;
  const type = async (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  return { el, http, close, settle, market, button, type };
}

describe('RatesFeesDialog', () => {
  it('affiche le taux du marché (sans mention de source) et le reprend pour achat et vente', async () => {
    const { el, http, close, settle, market, button } = await setup();
    market.flush({
      base: 'USD',
      quote: 'CDF',
      rate: '2274.781975',
      providerUpdatedAt: AT,
      provider: 'ExchangeRate-API',
      providerUrl: 'https://www.exchangerate-api.com',
    });
    await settle();
    expect(el.querySelector('.market__value')?.textContent).toMatch(/1 USD = 2\s274,781975 CDF/);
    expect(el.querySelector('.market')?.textContent).not.toContain('Source');

    // Plus de saisie manuelle : le taux vient du marché
    expect(el.querySelector('#rf-buy')).toBeNull();
    expect(el.querySelector('#rf-sell')).toBeNull();
    expect(el.querySelector('.rate-summary')?.textContent).toMatch(/1 USD = 2\s850 \(achat\)/);

    button('Utiliser ce taux').click();
    await settle();
    expect(el.querySelector('.rate-summary__item--pending')?.textContent).toMatch(
      /1 USD = 2\s274,781975 CDF/,
    );

    button('Enregistrer').click();
    await settle();
    expect(el.textContent).toContain('Taux de change (taux du marché)');
    button('Enregistrer les 2 modifications').click();
    await settle();
    const req = http.expectOne('/api/admin/settings/exchange-rates');
    expect(req.request.body).toEqual({
      base: 'USD',
      buy: '2274.781975',
      sell: '2274.781975',
      source: 'API',
    });
    req.flush(null);
    await settle();
    expect(close).toHaveBeenCalledWith('USD : 2 modifications enregistrées.');
  });

  it('enregistre seulement les frais modifiés, en saisie manuelle', async () => {
    const { http, close, settle, market, button, type } = await setup();
    market.flush(
      { error: { code: 'MARKET_RATE_UNAVAILABLE', message: 'Indisponible.' } },
      { status: 502, statusText: 'Bad Gateway' },
    );
    await settle();
    await type('#rf-fee-AIRTIME-fixed', '0,5');
    button('Enregistrer').click();
    await settle();
    button('Enregistrer la modification').click();
    await settle();
    http.expectNone('/api/admin/settings/exchange-rates');
    const req = http.expectOne('/api/admin/settings/fees');
    expect(req.request.body).toEqual({
      currency: 'USD',
      fees: [{ operation: 'AIRTIME', fixed: '0.5', percent: null, min: null, max: null }],
    });
    req.flush({ changed: 1 });
    await settle();
    expect(close).toHaveBeenCalledWith('USD : 1 modification enregistrée.');
  });

  it('« Annuler » revient au taux enregistré', async () => {
    const { el, settle, market, button } = await setup();
    market.flush({
      base: 'USD',
      quote: 'CDF',
      rate: '2274.781975',
      providerUpdatedAt: AT,
      provider: 'ExchangeRate-API',
      providerUrl: 'https://www.exchangerate-api.com',
    });
    await settle();
    button('Utiliser ce taux').click();
    await settle();
    expect(el.querySelector('.rate-summary__item--pending')).not.toBeNull();
    button('Annuler').click();
    await settle();
    expect(el.querySelector('.rate-summary__item--pending')).toBeNull();
    expect(button('Enregistrer').disabled).toBe(true);
  });
});
