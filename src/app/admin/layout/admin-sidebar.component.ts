import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ADMIN_NAV } from '../../core/auth/admin-nav';
import type { AdminNavItem } from '../../core/auth/admin-nav';
import { AdminApi } from '../../core/api/admin-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { PhotoDialog } from '../../shared/ui/photo.dialog';
import type { PhotoDialogData } from '../../shared/ui/photo.dialog';
import { SnackbarService } from '../../shared/ui/snackbar.service';

/**
 * Menu latéral bleu nuit (240 px) commun aux écrans admin.
 * Les entrées sans permission « Voir » sont masquées ; tout en bas : l'administrateur connecté (GET /api/admin/me).
 */
@Component({
  selector: 'kp-admin-sidebar',
  imports: [RouterLink, RouterLinkActive, IconComponent, AvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-sidebar.component.html',
  styleUrl: './admin-sidebar.component.scss',
})
export class AdminSidebarComponent {
  private readonly store = inject(AuthStore);
  private readonly dialog = inject(Dialog);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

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

  /** Sa propre photo de profil (D35) : fenêtre « Ma photo », puis le profil est rechargé. */
  async editPhoto(): Promise<void> {
    const me = this.me();
    if (!me) return;
    const ref = this.dialog.open<string, PhotoDialogData>(PhotoDialog, {
      data: {
        title: 'Ma photo',
        name: me.fullName,
        photoUrl: me.photoUrl,
        upload: (photo) => this.api.uploadMyPhoto(photo),
        remove: () => this.api.removeMyPhoto(),
      },
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'photo-title',
    });
    const result = await firstValueFrom(ref.closed);
    if (!result) return;
    this.snackbar.success(result);
    try {
      this.store.setMe(await this.api.me());
    } catch {
      // Sans gravité : la photo apparaîtra au prochain chargement.
    }
  }

  logout(): void {
    void this.store.logout();
  }
}
