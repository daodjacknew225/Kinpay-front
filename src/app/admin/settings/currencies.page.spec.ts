import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PermissionKey, SettingsResponse } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { CurrenciesPage } from './currencies.page';

function settings(): SettingsResponse {
  return {
    currencies: [
      { code: 'CDF', name: 'Franc congolais', symbol: 'FC', isDefault: true, isActive: true },
      { code: 'EUR', name: 'Euro', symbol: '€', isDefault: false, isActive: false },
      { code: 'USD', name: 'Dollar américain', symbol: '$', isDefault: false, isActive: true },
    ],
    exchangeRate: { current: null, history: [] },
    fees: [],
    limits: [],
    modules: [],
  };
}

async function setup(permissions: PermissionKey[] = ['CURRENCIES:VIEW', 'CURRENCIES:EDIT']) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
  const fixture = TestBed.createComponent(CurrenciesPage);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  http.expectOne('/api/admin/settings').flush(settings());
  await settle();
  return { el, http, settle };
}

describe('CurrenciesPage', () => {
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => c.remove()));

  it("n'affiche que les devises, en cartes", async () => {
    const { el } = await setup();
    expect(el.querySelector('h1')?.textContent).toBe('Devises');
    const cards = [...el.querySelectorAll('.currency-card')];
    expect(cards.map((c) => c.querySelector('.currency-card__code')?.textContent)).toEqual([
      'CDF',
      'EUR',
      'USD',
    ]);
    expect(cards[0]!.classList).toContain('is-default');
    expect(cards[0]!.textContent).toContain('Par défaut');
    expect(cards[1]!.classList).toContain('is-inactive');
    expect(cards[1]!.textContent).toContain('Désactivée');
    expect(cards[2]!.textContent).toContain('Dollar américain');
    expect(el.textContent).toContain('3 devises · 2 actives');
    // Plus de taux, frais, plafonds ni modules sur cet écran
    expect(el.textContent).not.toMatch(/Taux de change|Grille de frais|Plafonds|Modules/);
  });

  it('ouvre la fenêtre de modification depuis une carte', async () => {
    const { el, settle } = await setup();
    el.querySelector<HTMLButtonElement>('[aria-label="Modifier la devise USD"]')!.click();
    await settle();
    expect(document.querySelector('kp-currency-dialog h2')?.textContent).toContain(
      'Modifier la devise USD',
    );
  });

  it('ouvre la fenêtre d’ajout depuis la carte « Ajouter une devise »', async () => {
    const { el, settle } = await setup();
    el.querySelector<HTMLButtonElement>('.currency-add')!.click();
    await settle();
    expect(document.querySelector('kp-currency-dialog h2')?.textContent).toContain(
      'Ajouter une devise',
    );
  });

  it('en lecture seule : ni ajout ni modification', async () => {
    const { el } = await setup(['CURRENCIES:VIEW']);
    expect(el.querySelectorAll('.currency-card')).toHaveLength(3);
    expect(el.querySelector('.currency-add')).toBeNull();
    expect(el.querySelector('[aria-label^="Modifier la devise"]')).toBeNull();
    expect(el.querySelector('kp-page-header button')).toBeNull();
  });

  it('options par carte : Modifier, Taux & Frais, Plafonds KYC (désactivée : Modifier seul)', async () => {
    const { el } = await setup(['CURRENCIES:VIEW', 'CURRENCIES:EDIT', 'FEES:VIEW', 'FEES:EDIT']);
    const [cdf, eur] = [...el.querySelectorAll('.currency-card')];
    const options = (card: Element) =>
      [...card.querySelectorAll<HTMLButtonElement>('.option')].map((b) => [
        b.textContent?.trim(),
        b.disabled,
      ]);
    expect(options(cdf!)).toEqual([
      ['Modifier', false],
      ['Taux & Frais', false],
      ['Plafonds KYC', false],
    ]);
    expect(options(eur!)).toEqual([
      ['Modifier', false],
      ['Taux & Frais', true],
      ['Plafonds KYC', true],
    ]);
    expect(eur!.textContent).toContain('Réactivez la devise');
  });

  it('interrupteur : CDF verrouillé, réactiver EUR est immédiat', async () => {
    const { el, http, settle } = await setup();
    const switches = [...el.querySelectorAll<HTMLInputElement>('input[role="switch"]')];
    expect(switches[0]!.disabled).toBe(true);
    expect(switches[0]!.checked).toBe(true);

    switches[1]!.click();
    await settle();
    const req = http.expectOne('/api/admin/settings/currencies/EUR');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ isActive: true });
    req.flush(null);
    await settle();
    http.expectOne('/api/admin/settings').flush(settings());
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toBe('Devise EUR activée.');
  });

  it('désactiver demande une confirmation ; Annuler laisse la devise active', async () => {
    const { el, http, settle } = await setup();
    const usd = [...el.querySelectorAll<HTMLInputElement>('input[role="switch"]')][2]!;
    usd.click();
    await settle();
    const dialog = document.querySelector('kp-confirm-dialog')!;
    expect(dialog.textContent).toContain('Désactiver USD ?');
    [...dialog.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Annuler')!
      .click();
    await settle();
    expect(usd.checked).toBe(true);
    http.verify();
  });
});
