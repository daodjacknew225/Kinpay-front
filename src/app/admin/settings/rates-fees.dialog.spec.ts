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
  kind: 'FIAT' as const,
  decimals: 2,
  logoUrl: null,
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
      tiers: [],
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

  it('définit les plages d’une opération (fixe puis %) et n’envoie que celle-ci', async () => {
    const { el, http, close, settle, market, button, type } = await setup();
    market.flush(
      { error: { code: 'MARKET_RATE_UNAVAILABLE', message: 'Indisponible.' } },
      { status: 502, statusText: 'Bad Gateway' },
    );
    await settle();
    expect(el.querySelectorAll('.op')).toHaveLength(10);
    expect(el.querySelector('.op__summary')?.textContent?.trim()).toBe('À définir');

    // « Définir » ouvre l'opération avec une première plage à partir de 0
    el.querySelector<HTMLButtonElement>('[aria-label="Définir — Recharge mobile"]')!.click();
    await settle();
    const from0 = el.querySelector<HTMLInputElement>('#tier-AIRTIME-0-from')!;
    expect(from0.value).toBe('0');
    expect(from0.disabled).toBe(true);
    await type('#tier-AIRTIME-0-value', '0,5');

    button('+ Ajouter une plage').click();
    await settle();
    await type('#tier-AIRTIME-1-from', '10 000');
    const typeSelect = el.querySelector<HTMLSelectElement>('#tier-AIRTIME-1-type')!;
    typeSelect.value = 'PERCENT';
    typeSelect.dispatchEvent(new Event('change'));
    await settle();
    await type('#tier-AIRTIME-1-value', '1');
    expect(el.querySelector('#tier-AIRTIME-0-from-hint')?.textContent).toMatch(
      /jusqu’à 10\s000 \$/,
    );
    expect(el.querySelector('#tier-AIRTIME-1-from-hint')?.textContent).toBe('et plus');

    button('Enregistrer').click();
    await settle();
    expect(el.querySelector('kp-changes-table')?.textContent).toMatch(
      /Recharge mobile.*À définir.*0 : 0,5 \$ · dès 10\s000 \$ : 1 %/s,
    );
    button('Enregistrer la modification').click();
    await settle();
    http.expectNone('/api/admin/settings/exchange-rates');
    const req = http.expectOne('/api/admin/settings/fees');
    expect(req.request.body).toEqual({
      currency: 'USD',
      fees: [
        {
          operation: 'AIRTIME',
          tiers: [
            { from: '0', type: 'FIXED', value: '0.5' },
            { from: '10000', type: 'PERCENT', value: '1' },
          ],
        },
      ],
    });
    req.flush({ changed: 1 });
    await settle();
    expect(close).toHaveBeenCalledWith('USD : 1 modification enregistrée.');
  });

  it('refuse un seuil qui n’est pas supérieur au précédent et un % au-delà de 100', async () => {
    const { el, settle, market, button, type } = await setup();
    market.flush(null, { status: 502, statusText: 'Bad Gateway' });
    await settle();
    el.querySelector<HTMLButtonElement>('[aria-label="Définir — Recharge mobile"]')!.click();
    await settle();
    await type('#tier-AIRTIME-0-value', '5');
    button('+ Ajouter une plage').click();
    await settle();
    await type('#tier-AIRTIME-1-from', '0');
    const typeSelect = el.querySelector<HTMLSelectElement>('#tier-AIRTIME-1-type')!;
    typeSelect.value = 'PERCENT';
    typeSelect.dispatchEvent(new Event('change'));
    await type('#tier-AIRTIME-1-value', '150');
    button('Enregistrer').click();
    await settle();
    expect(el.textContent).toContain('Doit être supérieur au seuil précédent.');
    expect(el.querySelector('#tier-AIRTIME-1-value-error')?.textContent).toContain(
      'Entre 0 et 100',
    );
    expect(el.querySelector('kp-changes-table')).toBeNull();
  });

  it('supprimer la première plage : la suivante repart de 0', async () => {
    const { el, settle, market, button, type } = await setup();
    market.flush(null, { status: 502, statusText: 'Bad Gateway' });
    await settle();
    el.querySelector<HTMLButtonElement>('[aria-label="Définir — Recharge mobile"]')!.click();
    await settle();
    button('+ Ajouter une plage').click();
    await settle();
    await type('#tier-AIRTIME-1-from', '5000');
    el.querySelector<HTMLButtonElement>(
      '[aria-label="Supprimer la plage 1 — Recharge mobile"]',
    )!.click();
    await settle();
    expect(el.querySelectorAll('#tiers-AIRTIME .tier')).toHaveLength(1);
    expect(el.querySelector<HTMLInputElement>('#tier-AIRTIME-0-from')!.value).toBe('0');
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

describe('RatesFeesDialog — paiement NFC (D34)', () => {
  it('le payeur du paiement NFC se choisit ; les autres opérations gardent le leur', async () => {
    const { el, http, close, settle, market, button } = await setup();
    market.flush(null, { status: 502, statusText: 'Bad Gateway' });
    await settle();
    const selects = el.querySelectorAll<HTMLSelectElement>('.op__payer--edit select');
    expect(selects).toHaveLength(1);
    expect(selects[0]!.getAttribute('aria-label')).toBe('Qui paie les frais — Paiement NFC');
    expect([...selects[0]!.options].map((o) => o.textContent?.trim())).toEqual([
      'Client',
      'Marchand',
    ]);

    selects[0]!.value = 'MERCHANT';
    selects[0]!.dispatchEvent(new Event('change'));
    await settle();
    button('Enregistrer').click();
    await settle();
    expect(el.querySelector('kp-changes-table')?.textContent).toMatch(
      /Paiement NFC · payé par.*Client.*Marchand/s,
    );
    button('Enregistrer la modification').click();
    await settle();
    const req = http.expectOne('/api/admin/settings/fees');
    expect(req.request.body).toEqual({
      currency: 'USD',
      fees: [{ operation: 'NFC_PAYMENT', tiers: [], payer: 'MERCHANT' }],
    });
    req.flush({ changed: 1 });
    await settle();
    expect(close).toHaveBeenCalledWith('USD : 1 modification enregistrée.');
  });
});
