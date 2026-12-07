import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Type } from '@angular/core';
import { ERROR_MESSAGES } from '../domain';
import { SpaceStore } from '../core/space/space.store';
import { SnackbarService } from '../shared/ui/snackbar.service';
import {
  makeSpaceLogin,
  makeSpaceMe,
  makeSpaceTx,
  makeSpaceWallets,
} from '../testing/space-fixtures';
import { ActivationPage } from './auth/activation.page';
import { SignupPage } from './auth/signup.page';
import { SpaceLoginPage } from './auth/space-login.page';
import { SpaceHomePage } from './space-home.page';
import { signedNet, spaceNote, spaceTitle } from './space-display';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

async function setup<T>(component: Type<T>) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(component);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const type = (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();
  };
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  return { fixture, el, http, navigate, type, submit, settle };
}

describe('Connexion à l’espace (D43)', () => {
  it('téléphone saisi librement + code PIN → espace du titulaire', async () => {
    const { el, http, navigate, type, submit, settle } = await setup(SpaceLoginPage);
    expect(el.textContent).toContain('Première connexion ou code PIN oublié ?');
    type('#phone', '081 234 5678');
    type('#pin', '481516');
    await submit();
    const req = http.expectOne('/api/me/auth/login');
    expect(req.request.body).toEqual({ phone: '+243812345678', pin: '481516' });
    expect(req.request.withCredentials).toBe(true);
    req.flush(makeSpaceLogin({ type: 'AGENT' }));
    await settle();
    expect(navigate).toHaveBeenCalledWith('/agent');
  });

  it('erreur de l’API en snackbar ; numéro invalide refusé avant l’envoi', async () => {
    const { http, type, submit, settle } = await setup(SpaceLoginPage);
    type('#phone', '12345');
    type('#pin', '481516');
    await submit();
    http.expectNone('/api/me/auth/login');

    type('#phone', '+243812345678');
    type('#pin', '000000');
    await submit();
    http.expectOne('/api/me/auth/login').flush(
      {
        error: {
          code: 'SPACE_INVALID_CREDENTIALS',
          message: ERROR_MESSAGES.SPACE_INVALID_CREDENTIALS,
        },
      },
      { status: 401, statusText: 'Unauthorized' },
    );
    await settle();
    expect(TestBed.inject(SnackbarService).current()).toMatchObject({
      kind: 'error',
      text: ERROR_MESSAGES.SPACE_INVALID_CREDENTIALS,
    });
  });
});

describe('Inscription et activation (D43)', () => {
  it('inscription : compte créé, étape suivante expliquée', async () => {
    const { el, http, type, submit, settle } = await setup(SignupPage);
    type('#firstName', 'Grâce');
    type('#lastName', 'Mbuyi');
    type('#phone', '0812345678');
    await submit();
    const req = http.expectOne('/api/me/auth/signup');
    expect(req.request.body).toEqual({
      firstName: 'Grâce',
      lastName: 'Mbuyi',
      phone: '+243812345678',
      email: undefined,
    });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(el.textContent).toContain('Votre compte est créé');
    expect(el.textContent).toContain('+243 81 234 5678');
  });

  it('activation : code PIN trop simple refusé, puis espace activé', async () => {
    const { el, http, navigate, type, submit, settle } = await setup(ActivationPage);
    type('#phone', '+243812345678');
    type('#code', '1234-5678');
    type('#pin', '123456');
    type('#confirm', '123456');
    await submit();
    http.expectNone('/api/me/auth/activate');
    expect(el.textContent).toContain('Code PIN trop simple');

    type('#pin', '481516');
    type('#confirm', '481516');
    await submit();
    const req = http.expectOne('/api/me/auth/activate');
    expect(req.request.body).toEqual({ phone: '+243812345678', code: '12345678', pin: '481516' });
    req.flush(makeSpaceLogin());
    await settle();
    expect(navigate).toHaveBeenCalledWith('/client');
    expect(TestBed.inject(SpaceStore).me()?.id).toBe('acc-1');
  });

  it('activation : les deux codes PIN doivent correspondre', async () => {
    const { el, http, type, submit } = await setup(ActivationPage);
    type('#phone', '+243812345678');
    type('#code', '12345678');
    type('#pin', '481516');
    type('#confirm', '481517');
    await submit();
    http.expectNone('/api/me/auth/activate');
    expect(el.textContent).toContain('Les deux codes PIN ne correspondent pas.');
  });
});

describe('Accueil de l’espace (D43)', () => {
  it('soldes par monnaie et dernières opérations vues par le titulaire', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(SpaceStore).setMe(makeSpaceMe());
    const fixture = TestBed.createComponent(SpaceHomePage);
    await fixture.whenStable();
    TestBed.inject(HttpTestingController).expectOne('/api/me/wallets').flush(makeSpaceWallets());
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const text = norm(el.textContent);
    expect(el.querySelector('h1')?.textContent).toBe('Accueil');
    expect(text).toContain('Actions rapides');
    expect([...el.querySelectorAll('a.sh__action')].map((x) => x.textContent?.trim())).toEqual([
      'Envoyer',
      'Recevoir',
      'Destinataires',
    ]);
    const soon = [...el.querySelectorAll('.sh__action.is-soon')];
    expect(soon.map((x) => x.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Changer Bientôt',
      'Payer Bientôt',
      'Demander Bientôt',
    ]);
    expect(text).toContain('19 800 FC');
    expect(text).toContain('Solde disponible');
    expect(text).toContain('Dépôt');
    expect(text).toContain('Chez l’agent Joseph Mbala');
    expect(text).toContain('+ 19 800 FC');
    // Aperçu du mois : reçu et envoyé par devise
    expect(norm(el.querySelector('.sh__mrow')?.textContent)).toContain('Reçu+ 19 800 FC');
    expect(el.querySelector('.sh__wallet')?.classList).toContain('tone--blue');
    expect(text).toContain('Vérification : niveau');

    // Soldes masqués, préférence gardée sur l'appareil
    el.querySelector<HTMLButtonElement>('.sh__mask')!.click();
    await fixture.whenStable();
    expect(norm(el.querySelector('.sh__balance')?.textContent)).toBe('•••• FC');
    expect(el.querySelector('.sh__mask')?.textContent).toContain('Afficher les soldes');
    expect(norm(el.textContent)).not.toContain('19 800');
    expect(localStorage.getItem('kp_space_hide_balances')).toBe('1');
    localStorage.removeItem('kp_space_hide_balances');
  });

  it('libellés : un agent voit le dépôt du client qu’il a servi, au débit', () => {
    const t = makeSpaceTx({ direction: 'DEBIT', net: '20000', counterpart: 'Grâce Mbuyi' });
    expect(spaceTitle(t, 'AGENT')).toBe('Dépôt d’un client');
    expect(spaceNote(t, 'AGENT')).toBe('Grâce Mbuyi');
    expect(norm(signedNet(t))).toBe('− 20 000 FC');
    expect(spaceTitle(makeSpaceTx({ type: 'AGENT_FUNDING', channel: null }), 'AGENT')).toBe(
      'Approvisionnement',
    );
    expect(
      spaceNote(
        makeSpaceTx({ channel: 'MOBILE_MONEY', operator: 'MPESA', counterpart: null }),
        'CLIENT',
      ),
    ).toBe('Mobile money · M-Pesa');
  });
});
