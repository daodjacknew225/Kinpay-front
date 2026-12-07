import { registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import localeFr from '@angular/common/locales/fr';
import { LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import type { ApplicationConfig } from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
} from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { loadingInterceptor } from './core/loading/loading.interceptor';
import { spaceInterceptor } from './core/space/space.interceptor';
import { reloadOnStaleChunk } from './core/util/stale-chunk';

registerLocaleData(localeFr);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
      // Onglet ouvert avant un déploiement : recharge au lieu d'un écran blanc
      withNavigationErrorHandler((error) => void reloadOnStaleChunk(error)),
    ),
    provideHttpClient(withInterceptors([loadingInterceptor, authInterceptor, spaceInterceptor])),
    { provide: LOCALE_ID, useValue: 'fr' },
  ],
};
