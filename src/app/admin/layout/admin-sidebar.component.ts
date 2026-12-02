import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ADMIN_NAV } from '../../core/auth/admin-nav';
import type { AdminNavItem } from '../../core/auth/admin-nav';
import { AuthStore } from '../../core/auth/auth.store';
import { IconComponent } from '../../shared/ui/icon.component';

/**
 * Menu latéral bleu nuit (240 px) commun aux écrans admin.
 * Les entrées sans permission « Voir » sont masquées ; tout en bas : l'administrateur connecté (GET /api/admin/me).
 */
@Component({
  selector: 'kp-admin-sidebar',
  imports: [RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-sidebar.component.html',
  styleUrl: './admin-sidebar.component.scss',
})
export class AdminSidebarComponent {
  private readonly store = inject(AuthStore);

  readonly me = this.store.me;

  /** Groupes visibles, sans les entrées interdites ; un groupe vide disparaît. */
  readonly groups = computed(() => {
    this.store.permissions(); // dépendance du signal
    return ADMIN_NAV.map((g) => ({
      label: g.label,
      items: g.items.filter((item) => item.screens.some((s) => this.store.can(s))),
    })).filter((g) => g.items.length > 0);
  });

  badgeValue(item: AdminNavItem): number | null {
    if (item.badge !== 'kycPending') return null;
    const count = this.me()?.counters.kycPending;
    return count ? count : null;
  }

  logout(): void {
    void this.store.logout();
  }
}
