import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { makeMe } from '../../testing/fixtures';
import { firstAllowedPath, guestGuard, sessionGuard } from './auth.guards';
import { AuthStore } from './auth.store';

describe('AuthStore.can et premier écran autorisé', () => {
  function storeWith(permissions: Parameters<typeof makeMe>[1]) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const store = TestBed.inject(AuthStore);
    store.setMe(makeMe({}, permissions));
    return store;
  }

  it('vérifie écran × action', () => {
    const store = storeWith(['AUDIT:VIEW', 'ROLES:VIEW']);
    expect(store.can('AUDIT')).toBe(true);
    expect(store.can('ROLES', 'EDIT')).toBe(false);
    expect(store.can('ACCOUNTS')).toBe(false);
  });

  it('ouvre le tableau de bord quand il est autorisé', () => {
    expect(firstAllowedPath(storeWith(['DASHBOARD:VIEW', 'AUDIT:VIEW']))).toBe('/admin');
  });

  it('ouvre le premier écran autorisé sinon', () => {
    expect(firstAllowedPath(storeWith(['AUDIT:VIEW']))).toBe('/admin/audit');
    expect(firstAllowedPath(storeWith([]))).toBe('/admin/aucun-acces');
  });
});

describe('Gardes avec une session à restaurer (rechargement de la page)', () => {
  function setup(session: boolean) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const store = TestBed.inject(AuthStore);
    // Restauration asynchrone, comme l'appel réel à /refresh
    vi.spyOn(store, 'ensureSession').mockImplementation(async () => {
      await new Promise((r) => setTimeout(r));
      if (session) store.setMe(makeMe({}, ['DASHBOARD:VIEW']));
      return session;
    });
    const run = (guard: typeof guestGuard) =>
      TestBed.runInInjectionContext(() =>
        guard({} as ActivatedRouteSnapshot, { url: '/' } as RouterStateSnapshot),
      ) as Promise<boolean | UrlTree>;
    return { run, router: TestBed.inject(Router) };
  }

  it('page de connexion : une session ouverte mène directement à la console', async () => {
    const { run, router } = setup(true);
    const result = await run(guestGuard);
    expect(result instanceof UrlTree && router.serializeUrl(result)).toBe('/admin');
  });

  it('page de connexion : sans session, le formulaire s’affiche', async () => {
    expect(await setup(false).run(guestGuard)).toBe(true);
  });

  it('changement de mot de passe : sans session, retour à la connexion', async () => {
    const { run, router } = setup(false);
    const result = await run(sessionGuard);
    expect(result instanceof UrlTree && router.serializeUrl(result)).toBe('/admin/connexion');
  });
});
