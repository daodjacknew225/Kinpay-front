import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { makeSpaceMe } from '../../testing/space-fixtures';
import { authInterceptor } from '../auth/auth.interceptor';
import { isSpaceHost, spaceGuard, spaceGuestGuard } from './space.guards';
import { spaceInterceptor } from './space.interceptor';
import { SpaceStore } from './space.store';

describe('Gardes des espaces (D43)', () => {
  function setup(session: 'CLIENT' | 'AGENT' | null) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const store = TestBed.inject(SpaceStore);
    vi.spyOn(store, 'ensureSession').mockImplementation(async () => {
      await new Promise((r) => setTimeout(r));
      if (session) store.setMe(makeSpaceMe({ type: session }));
      return session !== null;
    });
    const run = (guard: ReturnType<typeof spaceGuard>, url = '/client') =>
      TestBed.runInInjectionContext(() =>
        guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
      ) as Promise<boolean | UrlTree>;
    return { run, router: TestBed.inject(Router) };
  }

  it('sans session : retour à la connexion, avec l’adresse demandée', async () => {
    const { run, router } = setup(null);
    const result = await run(spaceGuard('CLIENT'), '/client/historique');
    expect(result instanceof UrlTree && router.serializeUrl(result)).toBe(
      '/espace/connexion?redirect=%2Fclient%2Fhistorique',
    );
  });

  it('le bon espace s’ouvre ; un agent qui ouvre /client arrive sur /agent', async () => {
    expect(await setup('CLIENT').run(spaceGuard('CLIENT'))).toBe(true);
    const { run, router } = setup('AGENT');
    const result = await run(spaceGuard('CLIENT'));
    expect(result instanceof UrlTree && router.serializeUrl(result)).toBe('/agent');
  });

  it('pages d’accès : une session ouverte mène à l’espace', async () => {
    const { run, router } = setup('CLIENT');
    const result = await run(spaceGuestGuard);
    expect(result instanceof UrlTree && router.serializeUrl(result)).toBe('/client');
    expect(await setup(null).run(spaceGuestGuard)).toBe(true);
  });

  it('adresse des espaces : app.kinpay.cd et recette-app.kinpay.cd seulement', () => {
    expect(isSpaceHost('app.kinpay.cd')).toBe(true);
    expect(isSpaceHost('recette-app.kinpay.cd')).toBe(true);
    expect(isSpaceHost('admin.kinpay.cd')).toBe(false);
    expect(isSpaceHost('recette.kinpay.cd')).toBe(false);
    expect(isSpaceHost('localhost')).toBe(false);
  });
});

describe('Intercepteur des espaces (D43)', () => {
  function setup() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor, spaceInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    return {
      http: TestBed.inject(HttpClient),
      ctrl: TestBed.inject(HttpTestingController),
      store: TestBed.inject(SpaceStore),
    };
  }

  afterEach(() => {
    document.cookie = 'kp_space_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('ajoute le jeton du titulaire sur /api/me, jamais celui-ci sur /api/admin', async () => {
    const { http, ctrl, store } = setup();
    document.cookie = 'kp_space_csrf=csrf-titulaire; path=/';
    // Session ouverte : jeton en mémoire
    const login = store.login('+243812345678', '481516');
    ctrl.expectOne('/api/me/auth/login').flush({
      accessToken: 'jeton-titulaire',
      expiresIn: 900,
      me: makeSpaceMe(),
    });
    await login;

    void firstValueFrom(http.get('/api/me/wallets'));
    const req = ctrl.expectOne('/api/me/wallets');
    expect(req.request.headers.get('Authorization')).toBe('Bearer jeton-titulaire');
    req.flush({});

    void firstValueFrom(http.get('/api/admin/accounts')).catch(() => undefined);
    const admin = ctrl.expectOne('/api/admin/accounts');
    expect(admin.request.headers.get('Authorization')).toBeNull();
    admin.flush({});

    void firstValueFrom(http.post('/api/me/auth/logout', {}));
    const logout = ctrl.expectOne('/api/me/auth/logout');
    expect(logout.request.headers.get('X-CSRF-Token')).toBe('csrf-titulaire');
    logout.flush(null);
  });

  it('sur 401 : rafraîchit la session puis rejoue la requête', async () => {
    const { http, ctrl } = setup();
    document.cookie = 'kp_space_csrf=csrf-titulaire; path=/';
    const result = firstValueFrom(http.get<{ ok: boolean }>('/api/me'));
    ctrl.expectOne('/api/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    await new Promise((r) => setTimeout(r));
    ctrl.expectOne('/api/me/auth/refresh').flush({
      accessToken: 'nouveau-jeton',
      expiresIn: 900,
      me: makeSpaceMe(),
    });
    await new Promise((r) => setTimeout(r));
    const retry = ctrl.expectOne('/api/me');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer nouveau-jeton');
    retry.flush({ ok: true });
    expect(await result).toEqual({ ok: true });
  });
});
