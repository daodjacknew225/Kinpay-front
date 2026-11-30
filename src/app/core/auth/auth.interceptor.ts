import { HttpErrorResponse } from '@angular/common/http';
import type { HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { AuthStore } from './auth.store';
import { CSRF_COOKIE, readCookie } from './cookies';

/** Routes d'authentification qui n'utilisent pas le jeton d'accès. */
const PUBLIC_AUTH = [
  '/api/admin/auth/login',
  '/api/admin/auth/refresh',
  '/api/admin/auth/logout',
  '/api/admin/auth/forgot-password',
  '/api/admin/auth/reset-password',
  '/api/admin/auth/accept-invite',
];
/** Routes qui utilisent le cookie de rafraîchissement : en-tête CSRF obligatoire. */
const COOKIE_ROUTES = ['/api/admin/auth/refresh', '/api/admin/auth/logout'];

function withAuth(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
}

/**
 * - ajoute le jeton d'accès aux appels /api/admin/* ;
 * - ajoute l'en-tête X-CSRF-Token aux routes qui utilisent le cookie ;
 * - sur 401, tente un rafraîchissement puis rejoue la requête une fois ;
 * - sur 403 « changement de mot de passe requis », redirige vers l'écran dédié.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const store = inject(AuthStore);
  const router = inject(Router);
  const path = req.url.split('?')[0]!;

  if (COOKIE_ROUTES.includes(path)) {
    const csrf = readCookie(CSRF_COOKIE);
    return next(csrf ? req.clone({ setHeaders: { 'X-CSRF-Token': csrf } }) : req);
  }

  if (!path.startsWith('/api/admin/') || PUBLIC_AUTH.includes(path)) {
    return next(req);
  }

  return next(withAuth(req, store.accessToken())).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse)) return throwError(() => err);

      if (err.status === 401) {
        return from(store.refresh()).pipe(
          switchMap((ok) => {
            if (!ok) {
              void router.navigateByUrl('/admin/connexion');
              return throwError(() => err);
            }
            return next(withAuth(req, store.accessToken()));
          }),
        );
      }

      if (
        err.status === 403 &&
        (err.error as { error?: { code?: string } })?.error?.code === 'PASSWORD_CHANGE_REQUIRED'
      ) {
        void router.navigateByUrl('/admin/mot-de-passe');
      }
      return throwError(() => err);
    }),
  );
};
