import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { ADMIN_NAV } from '../../core/auth/admin-nav';
import type { AdminNavEntry, AdminNavLink } from '../../core/auth/admin-nav';
import { AuthStore } from '../../core/auth/auth.store';
import { IconComponent } from '../../shared/ui/icon.component';

/**
 * Menu latéral bleu nuit commun aux écrans admin (D39, maquette du porteur du projet) : liste sans
 * titres de section, entrées sans permission « Voir » masquées, écrans de phase 2 grisés
 * « Bientôt », Paramètres qui se déplie, encart « KinPay Cash » en bas. L'administrateur connecté
 * est en haut à droite de chaque écran (menu du profil).
 */
@Component({
  selector: 'kp-admin-sidebar',
  imports: [NgTemplateOutlet, RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-sidebar.component.html',
  styleUrl: './admin-sidebar.component.scss',
})
export class AdminSidebarComponent {
  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);

  /** Adresse courante (pour la surbrillance, écrans Comptes clients, Agents et Marchands compris). */
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** Choix explicite d'ouvrir ou fermer un sous-menu ; sinon il est ouvert sur l'un de ses écrans. */
  private readonly toggled = signal<Record<string, boolean>>({});

  /** Entrées visibles : liens autorisés, entrées « Bientôt », sous-menus non vides. */
  readonly entries = computed<AdminNavEntry[]>(() => {
    this.store.permissions(); // dépendance du signal
    const allowed = (l: AdminNavLink) => l.screens.some((s) => this.store.can(s));
    return ADMIN_NAV.flatMap((e): AdminNavEntry[] => {
      if (e.kind === 'link') return allowed(e) ? [e] : [];
      if (e.kind === 'group') {
        const children = e.children.filter(allowed);
        return children.length ? [{ ...e, children }] : [];
      }
      return [e];
    });
  });

  isActive(link: AdminNavLink): boolean {
    const tree = this.router.parseUrl(this.url());
    const segments = tree.root.children['primary']?.segments.map((s) => s.path) ?? [];
    const path = '/' + segments.join('/');
    if (link.query) {
      if (path !== link.path) return false;
      const params = tree.queryParams as Record<string, string | undefined>;
      const keys = Object.keys(link.query);
      if (keys.every((k) => params[k] === link.query![k])) return true;
      return !!link.defaultTab && keys.every((k) => params[k] === undefined);
    }
    if (link.path === '/admin') return path === '/admin';
    return path === link.path || path.startsWith(link.path + '/');
  }

  isOpen(group: AdminNavEntry): boolean {
    if (group.kind !== 'group') return false;
    return this.toggled()[group.label] ?? group.children.some((c) => this.isActive(c));
  }

  toggle(group: AdminNavEntry): void {
    const open = this.isOpen(group);
    this.toggled.update((t) => ({ ...t, [group.label]: !open }));
  }

  badgeValue(link: AdminNavLink): number | null {
    if (link.badge !== 'kycPending') return null;
    const count = this.store.me()?.counters.kycPending;
    return count ? count : null;
  }
}
