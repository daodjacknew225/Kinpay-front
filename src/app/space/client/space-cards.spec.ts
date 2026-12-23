import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { SpaceCardsDto, VirtualCardDto } from '../../domain';
import { SpaceStore } from '../../core/space/space.store';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { makeSpaceMe } from '../../testing/space-fixtures';
import { SpaceCardsPage } from './space-cards.page';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

const CARD: VirtualCardDto = {
  id: 'card-1',
  status: 'ACTIVE',
  holderName: 'Jean Mukendi',
  brand: 'visa',
  last4: '4242',
  expiry: '12/2029',
  balance: '25',
  currency: 'USD',
  balanceCheckedAt: '2026-12-17T10:00:00Z',
  statusReason: null,
  createdAt: '2026-12-17T09:00:00Z',
  activatedAt: '2026-12-17T09:00:05Z',
  terminatedAt: null,
  pendingOperation: null,
};

const VIEW: SpaceCardsDto = {
  enabled: true,
  sandbox: true,
  kycLevel: 2,
  requiredKycLevel: 2,
  canRequest: true,
  multipleCards: false,
  minFundAmount: '5',
  currency: 'USD',
  walletCurrencies: ['USD', 'CDF'],
  testMaxAmount: null,
  holder: null,
  prefill: { email: 'jean@example.com', line1: '12 avenue du Commerce', city: 'Kinshasa' },
  birthDateRequired: false,
  cards: [],
};

const http = () => TestBed.inject(HttpTestingController);
async function stable() {
  await new Promise((r) => setTimeout(r));
  await TestBed.inject(ApplicationRef).whenStable();
}

async function render(view: SpaceCardsDto) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(SpaceStore).setMe(makeSpaceMe());
  const fixture = TestBed.createComponent(SpaceCardsPage);
  await fixture.whenStable();
  http().expectOne('/api/me/cards').flush(view);
  await stable();
  return fixture.nativeElement as HTMLElement;
}

function type(root: ParentNode, selector: string, value: string, event = 'input') {
  const el = root.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
  el.value = value;
  el.dispatchEvent(new Event(event));
}

describe('Rubrique « Mes cartes » (D51)', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((e) => (e.innerHTML = ''));
  });

  it('service fermé, ou identité à vérifier au niveau 2', async () => {
    const off = await render({ ...VIEW, enabled: false });
    expect(off.querySelector('[data-off]')).not.toBeNull();
    expect(off.querySelector('[data-request]')).toBeNull();
    TestBed.resetTestingModule();

    const kyc = await render({ ...VIEW, kycLevel: 1, canRequest: false });
    expect(kyc.querySelector('[data-kyc]')).not.toBeNull();
    expect(kyc.querySelector('[data-kyc] a')?.getAttribute('href')).toBe('/client/identite');
    expect(kyc.querySelector('[data-request]')).toBeNull();
    expect(kyc.querySelector('[data-sandbox]')).toBeNull(); // pas de bandeau « mode test » (22/12/2026)
  });

  it('activation : informations du titulaire, frais d’activation seuls, code PIN', async () => {
    // Compte inscrit en ligne : date de naissance demandée
    const el = await render({ ...VIEW, birthDateRequired: true });
    expect(el.querySelector('[data-intro]')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('[data-request]')!.click();
    await stable();
    const drawer = document.querySelector('kp-card-request-drawer')!;
    expect(drawer.closest('.kp-drawer-panel')).not.toBeNull();
    // Prérempli depuis le compte
    expect(drawer.querySelector<HTMLInputElement>('#cr-email')!.value).toBe('jean@example.com');
    expect(drawer.querySelector<HTMLInputElement>('#cr-city')!.value).toBe('Kinshasa');

    // Champs manquants : message, on reste à l'étape 1
    drawer.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await stable();
    // Champs obligatoires marqués d'un astérisque ; les champs vides sont nommés et signalés
    expect(drawer.querySelector('label[for="cr-birth"] .field__req')).not.toBeNull();
    expect(drawer.querySelector('label[for="cr-postal"] .field__req')).toBeNull();
    expect(norm(drawer.querySelector('[role="alert"]')?.textContent)).toBe(
      'Complétez : Date de naissance, Lieu de naissance, Profession, Situation professionnelle, Usage prévu.',
    );
    expect(drawer.querySelector('#cr-birth')!.getAttribute('aria-invalid')).toBe('true');
    expect(drawer.querySelector('#cr-line1')!.getAttribute('aria-invalid')).toBeNull();

    type(drawer, '#cr-birth', 'Kinshasa');
    type(drawer, '#cr-birthdate', '1994-05-12');
    type(drawer, '#cr-occupation', 'Commerçant');
    type(drawer, '#cr-employment', 'self_employed', 'change');
    type(drawer, '#cr-purpose', 'online_shopping', 'change');
    // Revenu annuel et dépenses mensuelles : plus demandés (tranche la plus basse côté API)
    expect(drawer.querySelector('#cr-salary')).toBeNull();
    expect(drawer.querySelector('#cr-volume')).toBeNull();
    drawer.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await stable();
    // Étape 2 : plus de montant à charger, frais d'activation lus tout de suite (dollars)
    expect(drawer.querySelector('#cr-amount')).toBeNull();
    const usdQuote = http().expectOne((r) => r.url === '/api/me/cards/quote');
    expect(usdQuote.request.params.get('kind')).toBe('ISSUE');
    expect(usdQuote.request.params.has('amount')).toBe(false);
    expect(usdQuote.request.params.get('currency')).toBe('USD');
    usdQuote.flush({
      kind: 'ISSUE',
      cardAmount: '0',
      currency: 'USD',
      amount: '0',
      fee: '0',
      accountAmount: '0',
      rate: '1',
    });
    await stable();
    expect(norm(drawer.querySelector('[data-quote]')?.textContent)).toContain('Gratuit');

    // Frais payés en francs au cours KinPay
    type(drawer, '#cr-currency', 'CDF', 'change');
    await stable();
    const quote = http().expectOne((r) => r.url === '/api/me/cards/quote');
    expect(quote.request.params.get('currency')).toBe('CDF');
    quote.flush({
      kind: 'ISSUE',
      cardAmount: '0',
      currency: 'CDF',
      amount: '0',
      fee: '7250',
      accountAmount: '7250',
      rate: '2900',
    });
    await stable();
    expect(drawer.querySelector('[data-quote]')).not.toBeNull();
    expect(norm(drawer.querySelector('[data-total]')?.textContent)).toContain('7');

    type(drawer, '#cr-pin', '482915');
    drawer.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await stable();
    const post = http().expectOne((r) => r.method === 'POST' && r.url === '/api/me/cards');
    const body = post.request.body as Record<string, unknown>;
    expect(body).not.toHaveProperty('amount');
    expect(body['birthDate']).toBe('1994-05-12');
    expect(body['currency']).toBe('CDF');
    expect(body['pin']).toBe('482915');
    expect(typeof body['idempotencyKey']).toBe('string');
    expect(body['holder']).toMatchObject({
      email: 'jean@example.com',
      placeOfBirth: 'Kinshasa',
      employmentStatus: 'self_employed',
      accountPurpose: 'online_shopping',
      postalCode: '',
    });
    expect(body['holder']).not.toHaveProperty('annualSalary');
    expect(body['holder']).not.toHaveProperty('expectedMonthlyVolume');
    post.flush({ ...CARD, status: 'PENDING', last4: null });
    await stable();
    expect(document.querySelector('kp-card-request-drawer')).toBeNull();
    // Rechargement de la liste
    http()
      .expectOne('/api/me/cards')
      .flush({ ...VIEW, canRequest: false, cards: [CARD] });
    await stable();
    http().expectOne('/api/me/cards/card-1/transactions').flush([]);
    await stable();
    expect(el.querySelector('kp-virtual-card')).not.toBeNull();
  });

  it('carte active : mouvements, gel ; opération en cours affichée', async () => {
    const el = await render({ ...VIEW, canRequest: false, cards: [CARD] });
    http()
      .expectOne('/api/me/cards/card-1/transactions')
      .flush([
        {
          id: 't1',
          date: '2026-12-17T11:00:00Z',
          description: 'Achat',
          amount: '3.5',
          type: 'DEBIT',
          status: 'success',
          merchant: 'Netflix',
        },
      ]);
    await stable();
    expect(norm(el.querySelector('[data-moves]')?.textContent)).toContain('Netflix');
    expect(el.querySelector('[data-request]')).toBeNull();
    expect(el.querySelector('[data-empty-card]')).toBeNull();

    el.querySelector<HTMLButtonElement>('[data-freeze]')!.click();
    await stable();
    http()
      .expectOne((r) => r.method === 'POST' && r.url === '/api/me/cards/card-1/freeze')
      .flush({ ...CARD, status: 'FROZEN' });
    await stable();
    http()
      .expectOne('/api/me/cards')
      .flush({
        ...VIEW,
        canRequest: false,
        cards: [
          {
            ...CARD,
            status: 'FROZEN',
            pendingOperation: {
              id: 'op-1',
              cardId: 'card-1',
              kind: 'UNLOAD',
              status: 'PENDING',
              cardAmount: '5',
              currency: 'USD',
              amount: '5',
              fee: '0',
              accountAmount: '5',
              rate: '1',
              failureReason: null,
              transactionRef: null,
              createdAt: '2026-12-17T11:05:00Z',
              completedAt: null,
            },
          },
        ],
      });
    await stable();
    http()
      .match('/api/me/cards/card-1/transactions')
      .forEach((r) => r.flush([]));
    await stable();
    expect(el.querySelector('[data-unfreeze]')).not.toBeNull();
    expect(norm(el.querySelector('[data-pending]')?.textContent)).toContain(
      'Retrait vers le portefeuille',
    );
  });

  it('carte activée vide : invitation à la recharger', async () => {
    const el = await render({ ...VIEW, canRequest: false, cards: [{ ...CARD, balance: '0.00' }] });
    http().expectOne('/api/me/cards/card-1/transactions').flush([]);
    await stable();
    expect(norm(el.querySelector('[data-empty-card]')?.textContent)).toContain('chargez-la');
    el.querySelector<HTMLButtonElement>('[data-fund-now]')!.click();
    await stable();
    expect(document.querySelector('kp-card-action-dialog #ca-amount')).not.toBeNull();
  });

  it('vérification à terminer chez l’émetteur : bouton « Terminer ma vérification »', async () => {
    const holder = {
      status: 'PENDING' as const,
      email: 'jean@example.com',
      rejectionReason: null,
      completionLink: 'https://verify.example.com/kyc/abc',
      placeOfBirth: 'Kinshasa',
      occupation: 'Commerçant',
      employmentStatus: 'self_employed',
      accountPurpose: 'online_shopping',
      annualSalary: '0-5000',
      expectedMonthlyVolume: '0-500',
      line1: '12 avenue du Commerce',
      city: 'Kinshasa',
      state: 'Kinshasa',
      postalCode: '00000',
    };
    const el = await render({
      ...VIEW,
      canRequest: false,
      holder,
      cards: [{ ...CARD, status: 'PENDING', last4: null, balance: '0.00' }],
    });
    await stable();
    const link = el.querySelector<HTMLAnchorElement>('[data-complete-kyc-link]')!;
    expect(link.getAttribute('href')).toBe('https://verify.example.com/kyc/abc');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(norm(el.querySelector('[data-complete-kyc]')?.textContent)).toContain('Dernière étape');
    expect(el.querySelector('[data-pending]')).toBeNull();
  });

  it('carte non créée : motif terminé par un point, « Retirer de la liste »', async () => {
    const failed: VirtualCardDto = {
      ...CARD,
      id: 'card-2',
      status: 'FAILED',
      last4: null,
      balance: '0',
      activatedAt: null,
      statusReason: 'Régularisée : Pays refusé par l’émetteur',
    };
    const el = await render({ ...VIEW, cards: [failed] });
    expect(norm(el.querySelector('[data-failed]')?.textContent)).toBe(
      'Régularisée : Pays refusé par l’émetteur. Les sommes prélevées ont été rendues sur votre portefeuille.',
    );
    // Confirmation d'abord : « Annuler » ne fait rien
    const hideButton = el.querySelector<HTMLButtonElement>('[data-hide-card]')!;
    const confirmButtons = () => [...document.querySelectorAll('kp-confirm-dialog button')];
    hideButton.click();
    await stable();
    expect(norm(document.querySelector('kp-confirm-dialog')?.textContent)).toContain(
      'Retirer cette carte de la liste ?',
    );
    (confirmButtons().find((b) => norm(b.textContent) === 'Annuler') as HTMLButtonElement).click();
    await stable();
    http().expectNone((r) => r.url === '/api/me/cards/card-2/hide');
    hideButton.click();
    await stable();
    (confirmButtons().find((b) => norm(b.textContent) === 'Retirer') as HTMLButtonElement).click();
    await stable();
    http()
      .expectOne((r) => r.method === 'POST' && r.url === '/api/me/cards/card-2/hide')
      .flush(null);
    await stable();
    http()
      .expectOne('/api/me/cards')
      .flush({ ...VIEW, cards: [] });
    await stable();
    expect(el.querySelector('[data-hide-card]')).toBeNull();
    expect(TestBed.inject(SnackbarService).current()?.text).toBe('Carte retirée de la liste.');
  });
});
