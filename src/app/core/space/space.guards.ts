import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { Router } from '@angular/router';
import type { AccountType } from '../../domain';
import { SPACE_LOGIN_PATH, SpaceStore } from './space.store';

/**
 * Espace d'un type de compte : session obligatoire ; un titulaire d'un autre type est conduit
 * vers son propre espace (un client qui ouvre /agent arrive sur /client).
 */
export function spaceGuard(type: AccountType): CanActivateFn {
  return async (_route, state) => {
    // inject() uniquement avant le premier await (contexte d'injection)
    const store = inject(SpaceStore);
    const router = inject(Router);
    if (!(await store.ensureSession())) {
      return router.createUrlTree([SPACE_LOGIN_PATH], { queryParams: { redirect: state.url } });
    }
    return store.me()?.type === type ? true : router.parseUrl(store.home());
  };
}

/** Pages d'accès des titulaires : une session ouverte mène directement à l'espace. */
export const spaceGuestGuard: CanActivateFn = async () => {
  const store = inject(SpaceStore);
  const router = inject(Router);
  return (await store.ensureSession()) ? router.parseUrl(store.home()) : true;
};

/** Adresse des espaces web (app.kinpay.cd, recette-app.kinpay.cd) : la racine mène à leur connexion. */
export function isSpaceHost(hostname: string): boolean {
  return /^(recette-)?app\./.test(hostname);
}
