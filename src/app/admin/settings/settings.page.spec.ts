import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FEE_OPERATIONS, FEE_OPERATION_LABELS } from '../../domain';
import type { PermissionKey, SettingsResponse } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { SettingsPage } from './settings.page';

const AT = '2026-11-28T08:15:00.000Z';

function makeSettings(): SettingsResponse {
  const payer = (op: string) =>
    op === 'P2P_TRANSFER' ? 'SENDER' : op === 'MERCHANT_PAYMENT' ? 'MERCHANT' : 'CLIENT';
  return {
    currencies: [
      { code: 'CDF', name: 'Franc congolais', symbol: 'FC', isDefault: true, isActive: true },
      { code: 'USD', name: 'Dollar américain', symbol: '$', isDefault: false, isActive: true },
    ],
    exchangeRate: {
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
    fees: (['CDF', 'USD'] as const).flatMap((currency) =>
      FEE_OPERATIONS.map((operation) => ({
        operation,
        currency,
        fixed: null,
        percent: null,
        min: null,
        max: null,
        payer: payer(operation) as 'SENDER' | 'MERCHANT' | 'CLIENT',
        updatedAt: AT,
        updatedBy: null,
      })),
    ),
    limits: (['CDF', 'USD'] as const).flatMap((currency) =>
      ([0, 1, 2] as const).map((level) => ({
        level,
        currency,
        perTransaction: null,
        perDay: null,
        maxBalance: null,
        updatedAt: AT,
        updatedBy: null,
      })),
    ),
    modules: [
      {
        key: 'transfers',
        name: 'Transferts et QR',
        phase: 3,
        enabled: false,
        updatedAt: AT,
        updatedBy: null,
      },
    ],
  };
}

const ALL: PermissionKey[] = [
  'CURRENCIES:VIEW',
  'CURRENCIES:EDIT',
  'FEES:VIEW',
  'FEES:EDIT',
  'MODULES:VIEW',
  'MODULES:EDIT',
];

async function setup(permissions: PermissionKey[] = ALL) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
  const fixture = TestBed.createComponent(SettingsPage);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  http.expectOne('/api/admin/settings').flush(makeSettings());
  await settle();
  const type = async (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const button = (label: string, root: ParentNode = document) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.trim().startsWith(label),
    );
  return { fixture, http, el, settle, type, button };
}

describe('SettingsPage', () => {
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => c.remove()));

  it('affiche devises, taux, frais, plafonds et modules comme la maquette', async () => {
    const { el, button } = await setup();
    expect(el.querySelector('h1')?.textContent).toContain('Devises, taux et frais');
    expect(el.textContent).toContain('CDF · Franc congolais · FC');
    expect(el.textContent).toContain('Par défaut');
    expect(el.querySelector<HTMLInputElement>('#rate-buy')!.value).toBe('2850');
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain(
      'Dernière mise à jour : 28/11/2026 09:15 par Chadrack KALUME',
    );
    expect(el.querySelector<HTMLOptionElement>('option[value="API"]')!.disabled).toBe(true);

    const rows = [...el.querySelectorAll('#fees-title ~ * tbody tr, .settings__table tbody tr')];
    expect(rows.length).toBeGreaterThan(0);
    expect(el.textContent).toContain(FEE_OPERATION_LABELS.P2P_TRANSFER);
    expect(el.textContent).toContain('Expéditeur');
    expect(el.textContent).toContain('Niveau 2');
    expect(el.querySelector('#modules')?.textContent).toContain('Transferts et QR');
    expect(el.querySelector('#modules')?.textContent).toContain('Phase 3');
    expect(button('Enregistrer les modifications')!.disabled).toBe(true);
  });

  it('confirme puis enregistre seulement ce qui a changé', async () => {
    const { el, http, settle, type, button } = await setup();
    await type('#rate-buy', '2 860,5');
    await type('#fee-P2P_TRANSFER-CDF-fixed', '500');
    expect(button('Enregistrer les modifications')!.disabled).toBe(false);

    button('Enregistrer les modifications')!.click();
    await settle();
    const dialog = document.querySelector('kp-confirm-settings-dialog')!;
    expect(dialog.textContent).toContain('Taux de change');
    expect(dialog.textContent).toContain('1 USD → CDF (achat)');
    expect(dialog.textContent).toContain('Transfert entre clients · Frais fixe');
    expect(dialog.textContent).toMatch(/—\s*500 FC/);

    button('Enregistrer les 3 modifications', dialog)!.click();
    await settle();
    const rate = http.expectOne('/api/admin/settings/exchange-rates');
    expect(rate.request.body).toEqual({ buy: '2860.5', sell: '2900', source: 'MANUAL' });
    rate.flush(null);
    await settle();
    const fees = http.expectOne('/api/admin/settings/fees');
    expect(fees.request.body).toEqual({
      currency: 'CDF',
      fees: [{ operation: 'P2P_TRANSFER', fixed: '500', percent: null, min: null, max: null }],
    });
    fees.flush({ changed: 1 });
    await settle();
    http.expectOne('/api/admin/settings').flush(makeSettings());
    await settle();
    expect(el.querySelector('[role="status"]')?.textContent).toContain(
      '3 modifications enregistrées',
    );
    http.verify();
  });

  it('signale les valeurs invalides sans ouvrir la confirmation', async () => {
    const { el, http, type, button, settle } = await setup();
    await type('#fee-P2P_TRANSFER-CDF-min', '500');
    await type('#fee-P2P_TRANSFER-CDF-max', '100');
    expect(el.querySelector('#fee-P2P_TRANSFER-CDF-max-error')?.textContent).toContain(
      'supérieur ou égal au minimum',
    );
    expect(el.querySelector('#fee-P2P_TRANSFER-CDF-max')!.getAttribute('aria-invalid')).toBe(
      'true',
    );
    button('Enregistrer les modifications')!.click();
    await settle();
    expect(document.querySelector('kp-confirm-settings-dialog')).toBeNull();
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Corrigez les valeurs');
    http.verify();
  });

  it('le sélecteur de devise affiche la grille USD', async () => {
    const { el, settle, button } = await setup();
    button('USD', el.querySelector('#fees-title')!.closest('section')!)!.click();
    await settle();
    expect(el.querySelector('#fee-P2P_TRANSFER-USD-fixed')).not.toBeNull();
    expect(el.querySelector('#fee-P2P_TRANSFER-CDF-fixed')).toBeNull();
  });

  it('en lecture seule : cases désactivées et aucun bouton d’enregistrement', async () => {
    const { el, button } = await setup(['CURRENCIES:VIEW', 'FEES:VIEW', 'MODULES:VIEW']);
    expect(el.querySelector<HTMLInputElement>('#rate-buy')!.disabled).toBe(true);
    expect(el.querySelector<HTMLInputElement>('#fee-P2P_TRANSFER-CDF-fixed')!.disabled).toBe(true);
    expect(button('Enregistrer les modifications')).toBeUndefined();
  });
});
