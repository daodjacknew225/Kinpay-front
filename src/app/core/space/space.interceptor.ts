import { HttpErrorResponse } from '@angular/common/http';
import type { HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { SPACE_CSRF_COOKIE, readCookie } from '../auth/cookies';
import { SPACE_LOGIN_PATH, SpaceStore } from './space.store';

/** Routes d'accès des titulaires qui n'utilisent pas le jeton d'accès. */
const PUBLIC_AUTH = [
  '/api/me/auth/signup',
  '/api/me/auth/activate',
  '/api/me/auth/login',
  '/api/me/auth/refresh',
  '/api/me/auth/logout',
];
/** Routes qui utilisent le cookie de session : en-tête CSRF obligatoire. */
const COOKIE_ROUTES = ['/api/me/auth/refresh', '/api/me/auth/logout'];

function withAuth(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
}

/**
 * Espaces web des titulaires (D43), pendant de l'intercepteur de la console pour /api/me/* :
 * jeton d'accès, en-tête CSRF des routes à cookie, rafraîchissement puis nouvel essai sur 401.
 */
export const spaceInterceptor: HttpInterceptorFn = (req, next) => {
  const path = req.url.split('?')[0]!;
  if (path !== '/api/me' && !path.startsWith('/api/me/')) return next(req);

  if (COOKIE_ROUTES.includes(path)) {
    const csrf = readCookie(SPACE_CSRF_COOKIE);
    return next(csrf ? req.clone({ setHeaders: { 'X-CSRF-Token': csrf } }) : req);
  }
  if (PUBLIC_AUTH.includes(path)) return next(req);

  const store = inject(SpaceStore);
  const router = inject(Router);
  return next(withAuth(req, store.accessToken())).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401) return throwError(() => err);
      return from(store.refresh()).pipe(
        switchMap((ok) => {
          if (!ok) {
            void router.navigateByUrl(SPACE_LOGIN_PATH);
            return throwError(() => err);
          }
          return next(withAuth(req, store.accessToken()));
        }),
      );
    }),
  );
};
