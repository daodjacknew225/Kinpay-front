import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { AccountType, SpaceLoginResponse, SpaceMeDto } from '../../domain';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { SPACE_CSRF_COOKIE, readCookie } from '../auth/cookies';

/** Adresse de l'espace de chaque type de compte (D43). */
export const SPACE_PATHS: Record<AccountType, string> = {
  CLIENT: '/client',
  AGENT: '/agent',
  MERCHANT: '/marchand',
};

/** Page de connexion des titulaires. */
export const SPACE_LOGIN_PATH = '/espace/connexion';

/**
 * Session du titulaire connecté à son espace web (client, agent, marchand — D43), distincte de
 * celle des administrateurs. Jeton d'accès en mémoire seulement ; au rechargement de la page, la
 * session est restaurée grâce au cookie httpOnly `kp_space`.
 */
@Injectable({ providedIn: 'root' })
export class SpaceStore {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly token = signal<string | null>(null);
  private readonly profile = signal<SpaceMeDto | null>(null);
  private refreshing: Promise<boolean> | null = null;

  readonly accessToken = this.token.asReadonly();
  readonly me = this.profile.asReadonly();
  readonly isAuthenticated = computed(() => this.token() !== null && this.profile() !== null);
  /** Accueil de l'espace du titulaire connecté (« /client », « /agent », « /marchand »). */
  readonly home = computed(() => {
    const me = this.profile();
    return me ? SPACE_PATHS[me.type] : SPACE_LOGIN_PATH;
  });

  async login(phone: string, pin: string): Promise<SpaceMeDto> {
    return this.open(
      this.http.post<SpaceLoginResponse>(
        '/api/me/auth/login',
        { phone, pin },
        { withCredentials: true },
      ),
    );
  }

  /** Première connexion (ou code PIN oublié) : code d'activation + nouveau code PIN. */
  async activate(phone: string, code: string, pin: string): Promise<SpaceMeDto> {
    return this.open(
      this.http.post<SpaceLoginResponse>(
        '/api/me/auth/activate',
        { phone, code, pin },
        { withCredentials: true },
      ),
    );
  }

  /** Obtient un nouveau jeton d'accès ; les appels simultanés partagent la même requête. */
  refresh(): Promise<boolean> {
    if (!readCookie(SPACE_CSRF_COOKIE)) {
      this.clear();
      return Promise.resolve(false);
    }
    this.refreshing ??= firstValueFrom(
      this.http.post<SpaceLoginResponse>('/api/me/auth/refresh', {}, { withCredentials: true }),
    )
      .then((res) => {
        this.setSession(res);
        return true;
      })
      .catch(() => {
        this.clear();
        return false;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  /** Session valide en mémoire, ou restaurée depuis le cookie. */
  async ensureSession(): Promise<boolean> {
    return this.isAuthenticated() ? true : this.refresh();
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.http.post('/api/me/auth/logout', {}, { withCredentials: true }));
    } catch {
      // La session locale est fermée même si le serveur est injoignable.
    }
    this.clear();
    await this.router.navigateByUrl(SPACE_LOGIN_PATH);
  }

  setMe(me: SpaceMeDto): void {
    this.profile.set(me);
  }

  clear(): void {
    this.token.set(null);
    this.profile.set(null);
  }

  private async open(request: Observable<SpaceLoginResponse>): Promise<SpaceMeDto> {
    const res = await firstValueFrom(request);
    this.setSession(res);
    return res.me;
  }

  private setSession(res: SpaceLoginResponse): void {
    this.token.set(res.accessToken);
    this.profile.set(res.me);
  }
}
