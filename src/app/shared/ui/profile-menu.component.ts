import { Dialog } from '@angular/cdk/dialog';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminApi } from '../../core/api/admin-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { AvatarComponent } from './avatar.component';
import { IconComponent } from './icon.component';
import { PhotoDialog } from './photo.dialog';
import type { PhotoDialogData } from './photo.dialog';
import { SnackbarService } from './snackbar.service';

/**
 * Administrateur connecté, en haut à droite de chaque écran (D39) : photo, nom et rôle ; le menu
 * propose « Modifier ma photo » (D35) et « Se déconnecter ». Clavier : Entrée ou flèche bas
 * ouvre le menu, flèches pour se déplacer, Échap pour fermer.
 */
@Component({
  selector: 'kp-profile-menu',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem, AvatarComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (me(); as user) {
      <button
        type="button"
        class="profile"
        [cdkMenuTriggerFor]="menu"
        [cdkMenuPosition]="positions"
        [attr.aria-label]="'Mon compte : ' + user.fullName"
      >
        <kp-avatar [src]="user.photoUrl" [name]="user.fullName" [size]="38" />
        <span class="profile__who">
          <span class="profile__name">{{ user.fullName }}</span>
          <span class="profile__role">{{ user.role.name }}</span>
        </span>
        <kp-icon class="profile__chevron" name="chevron-down" [size]="16" />
      </button>

      <ng-template #menu>
        <div class="profile-menu" cdkMenu>
          <button
            type="button"
            class="profile-menu__item"
            cdkMenuItem
            (cdkMenuItemTriggered)="editPhoto()"
          >
            <kp-icon name="user" [size]="17" />
            Modifier ma photo
          </button>
          <button
            type="button"
            class="profile-menu__item profile-menu__item--danger"
            cdkMenuItem
            (cdkMenuItemTriggered)="logout()"
          >
            <kp-icon name="logout" [size]="17" />
            Se déconnecter
          </button>
        </div>
      </ng-template>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    .profile {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      max-width: 280px;
      padding: 4px 12px 4px 4px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      box-shadow: 0 1px 2px rgba(11, 31, 68, 0.04);
      font: inherit;
      text-align: left;
      color: var(--text);
      cursor: pointer;
      transition: border-color 0.15s;

      &:hover,
      &[aria-expanded='true'] {
        border-color: rgba(29, 91, 214, 0.35);
      }

      &:focus-visible {
        outline: 2px solid var(--primary);
        outline-offset: 2px;
      }
    }
    .profile__who {
      display: flex;
      flex-direction: column;
      min-width: 0;
      line-height: 1.3;
    }
    .profile__name {
      font-size: 14px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .profile__role {
      font-size: 12px;
      color: var(--text-muted);
    }
    .profile__chevron {
      flex: none;
      color: var(--text-muted);
    }
    // Petit écran : seulement la photo
    @media (max-width: 640px) {
      .profile {
        padding-right: 4px;
      }
      .profile__who,
      .profile__chevron {
        display: none;
      }
    }
    .profile-menu {
      display: flex;
      flex-direction: column;
      min-width: 210px;
      margin-top: 6px;
      padding: 6px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      box-shadow: var(--shadow-menu);
    }
    .profile-menu__item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 10px;
      border: 0;
      border-radius: 8px;
      background: none;
      font: inherit;
      font-size: 14px;
      text-align: left;
      color: var(--text);
      cursor: pointer;

      &:hover,
      &:focus {
        outline: none;
        background: var(--table-head-bg);
      }

      &:focus-visible {
        outline: 2px solid var(--primary);
        outline-offset: -2px;
      }
    }
    .profile-menu__item--danger {
      color: var(--danger-text);

      &:hover,
      &:focus {
        background: var(--danger-bg);
      }
    }
  `,
})
export class ProfileMenuComponent {
  private readonly store = inject(AuthStore);
  private readonly dialog = inject(Dialog);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly me = this.store.me;
  /** Menu sous le bouton, aligné à droite (repli au-dessus si la place manque). */
  readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top' },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom' },
  ];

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
