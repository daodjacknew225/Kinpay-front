import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ERROR_MESSAGES } from '../../domain';
import { makeMe } from '../../testing/fixtures';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { LoginPage } from './login.page';

async function setup() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(LoginPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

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

describe('LoginPage', () => {
  it('reprend les textes de la maquette et relie chaque champ à son label', async () => {
    const { el } = await setup();
    expect(el.querySelector('h2')?.textContent).toBe('Connexion');
    expect(el.querySelector('label[for="email"]')?.textContent).toBe('Adresse e-mail');
    expect(el.querySelector('label[for="pwd"]')?.textContent).toBe('Mot de passe');
    expect(el.querySelector('#email')).not.toBeNull();
    expect(el.querySelector('#pwd')).not.toBeNull();
    expect(el.textContent).toContain('Après 5 essais incorrects, le compte est bloqué 30 minutes.');
    expect(el.textContent).not.toMatch(/double authentification|code à 6 chiffres/i);
  });

  it("affiche le message d'erreur de l'API sans révéler si l'e-mail existe", async () => {
    const { el, http, type, submit, settle } = await setup();
    type('#email', 'inconnu@kinpay.cd');
    type('#pwd', 'mauvais');
    await submit();

    const req = http.expectOne('/api/admin/auth/login');
    expect(req.request.withCredentials).toBe(true);
    req.flush(
      { error: { code: 'INVALID_CREDENTIALS', message: ERROR_MESSAGES.INVALID_CREDENTIALS } },
      { status: 401, statusText: 'Unauthorized' },
    );
    await settle();

    expect(TestBed.inject(SnackbarService).current()).toMatchObject({
      kind: 'error',
      text: ERROR_MESSAGES.INVALID_CREDENTIALS,
    });
    // Le message n'est plus dans la carte : il passe par le snackbar
    expect(el.querySelector('.alert')).toBeNull();
  });

  it("affiche en snackbar le message d'information de l'URL (mot de passe modifié)", async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(LoginPage);
    fixture.componentRef.setInput('info', 'mot-de-passe-modifie');
    await fixture.whenStable();
    expect(TestBed.inject(SnackbarService).current()).toMatchObject({
      kind: 'success',
      text: 'Votre mot de passe a été modifié. Connectez-vous avec le nouveau.',
    });
  });

  it('redirige vers la console après une connexion réussie', async () => {
    const { http, type, submit, navigate, settle } = await setup();
    type('#email', 'c.kalume@kinpay.cd');
    type('#pwd', 'Kinshasa-2026!');
    await submit();
    http
      .expectOne('/api/admin/auth/login')
      .flush({ accessToken: 'jwt', expiresIn: 900, me: makeMe() });
    await settle();
    expect(navigate).toHaveBeenCalledWith('/admin');
  });

  it('envoie vers le changement de mot de passe à la première connexion', async () => {
    const { http, type, submit, navigate, settle } = await setup();
    type('#email', 'admin@kinpay.cd');
    type('#pwd', 'Init-Password-1');
    await submit();
    http
      .expectOne('/api/admin/auth/login')
      .flush({ accessToken: 'jwt', expiresIn: 900, me: makeMe({ mustChangePassword: true }) });
    await settle();
    expect(navigate).toHaveBeenCalledWith('/admin/mot-de-passe');
  });

  it('le bouton « œil » affiche puis masque le mot de passe', async () => {
    const { el, fixture } = await setup();
    const input = el.querySelector<HTMLInputElement>('#pwd')!;
    const toggle = el.querySelector<HTMLButtonElement>('.password-toggle')!;
    expect(input.type).toBe('password');
    expect(toggle.getAttribute('aria-label')).toBe('Afficher le mot de passe');
    expect(toggle.getAttribute('aria-controls')).toBe('pwd');
    expect(toggle.type).toBe('button');

    toggle.click();
    await fixture.whenStable();
    expect(input.type).toBe('text');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    toggle.click();
    await fixture.whenStable();
    expect(input.type).toBe('password');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('affiche une roue de chargement dans le bouton pendant la connexion', async () => {
    const { el, http, type, submit, settle } = await setup();
    type('#email', 'c.kalume@kinpay.cd');
    type('#pwd', 'Kinshasa-2026');
    await submit();
    const button = el.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.querySelector('kp-spinner')).not.toBeNull();
    expect(button.textContent).toContain('Connexion…');

    http
      .expectOne('/api/admin/auth/login')
      .flush(
        { error: { code: 'INVALID_CREDENTIALS', message: 'Identifiants incorrects.' } },
        { status: 401, statusText: 'Unauthorized' },
      );
    await settle();
    expect(button.getAttribute('aria-busy')).toBeNull();
    expect(button.querySelector('kp-spinner')).toBeNull();
  });
});
