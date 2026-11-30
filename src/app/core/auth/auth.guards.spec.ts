import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { makeMe } from '../../testing/fixtures';
import { firstAllowedPath } from './auth.guards';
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
