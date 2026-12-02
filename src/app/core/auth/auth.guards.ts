import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { Router } from '@angular/router';
import type { Screen } from '../../domain';
import { ADMIN_NAV } from './admin-nav';
import { AuthStore } from './auth.store';

/** Premier écran de la console que l'administrateur a le droit de voir. */
export function firstAllowedPath(store: AuthStore): string {
  for (const group of ADMIN_NAV) {
    for (const item of group.items) {
      if (!item.noActive && item.screens.some((s) => store.can(s))) return item.path;
    }
  }
  return '/admin/aucun-acces';
}

/** Console : session obligatoire et mot de passe initial changé. */
export const adminAuthGuard: CanActivateFn = async (_route, state) => {
  const store = inject(AuthStore);
  const router = inject(Router);
  if (!(await store.ensureSession())) {
    return router.createUrlTree(['/admin/connexion'], { queryParams: { redirect: state.url } });
  }
  if (store.me()?.mustChangePassword) return router.createUrlTree(['/admin/mot-de-passe']);
  return true;
};

/** Écran de changement de mot de passe : session obligatoire (même si le changement est exigé). */
export const sessionGuard: CanActivateFn = async () => {
  // inject() uniquement avant le premier await (hors de là, plus de contexte d'injection : NG0203)
  const store = inject(AuthStore);
  const router = inject(Router);
  return (await store.ensureSession()) ? true : router.createUrlTree(['/admin/connexion']);
};

/** Page de connexion : si une session existe déjà, on va directement dans la console. */
export const guestGuard: CanActivateFn = async () => {
  const store = inject(AuthStore);
  const router = inject(Router);
  if (await store.ensureSession()) {
    return router.createUrlTree([
      store.me()?.mustChangePassword ? '/admin/mot-de-passe' : '/admin',
    ]);
  }
  return true;
};

/** Écran protégé : redirige vers le premier écran autorisé si la permission « Voir » manque. */
export function permissionGuard(...screens: Screen[]): CanActivateFn {
  return () => {
    const store = inject(AuthStore);
    if (screens.some((s) => store.can(s))) return true;
    return inject(Router).parseUrl(firstAllowedPath(store));
  };
}
