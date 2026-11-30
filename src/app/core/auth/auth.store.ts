import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { permissionKey } from '../../domain';
import type {
  LoginResponse,
  MeResponse,
  PermissionAction,
  PermissionKey,
  Screen,
} from '../../domain';
import { firstValueFrom } from 'rxjs';
import { CSRF_COOKIE, readCookie } from './cookies';

/**
 * Session de l'administrateur connecté.
 * Le jeton d'accès reste en mémoire (jamais dans localStorage) ; au rechargement de la page,
 * la session est restaurée grâce au cookie httpOnly de rafraîchissement.
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly token = signal<string | null>(null);
  private readonly profile = signal<MeResponse | null>(null);
  private refreshing: Promise<boolean> | null = null;

  readonly accessToken = this.token.asReadonly();
  readonly me = this.profile.asReadonly();
  readonly isAuthenticated = computed(() => this.token() !== null && this.profile() !== null);
  readonly permissions = computed(() => new Set<PermissionKey>(this.profile()?.permissions ?? []));

  /** Le rôle de l'administrateur autorise-t-il cette action sur cet écran ? (masquage uniquement : l'API vérifie toujours) */
  can(screen: Screen, action: PermissionAction = 'VIEW'): boolean {
    return this.permissions().has(permissionKey(screen, action));
  }

  async login(email: string, password: string): Promise<MeResponse> {
    const res = await firstValueFrom(
      this.http.post<LoginResponse>(
        '/api/admin/auth/login',
        { email, password },
        { withCredentials: true },
      ),
    );
    this.setSession(res);
    return res.me;
  }

  /** Obtient un nouveau jeton d'accès ; les appels simultanés partagent la même requête. */
  refresh(): Promise<boolean> {
    if (!readCookie(CSRF_COOKIE)) {
      this.clear();
      return Promise.resolve(false);
    }
    this.refreshing ??= firstValueFrom(
      this.http.post<LoginResponse>('/api/admin/auth/refresh', {}, { withCredentials: true }),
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
      await firstValueFrom(this.http.post('/api/admin/auth/logout', {}, { withCredentials: true }));
    } catch {
      // La session locale est fermée même si le serveur est injoignable.
    }
    this.clear();
    await this.router.navigateByUrl('/admin/connexion');
  }

  setMe(me: MeResponse): void {
    this.profile.set(me);
  }

  clear(): void {
    this.token.set(null);
    this.profile.set(null);
  }

  private setSession(res: LoginResponse): void {
    this.token.set(res.accessToken);
    this.profile.set(res.me);
  }
}
