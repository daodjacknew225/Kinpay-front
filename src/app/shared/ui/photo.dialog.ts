import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ACCOUNT_PHOTO_MAX_BYTES, ACCOUNT_PHOTO_TYPES } from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { downscaleImage } from '../../core/util/image';
import { AvatarComponent } from './avatar.component';
import { DialogShellComponent } from './dialog-shell.component';
import { SnackbarService } from './snackbar.service';
import { SpinnerComponent } from './spinner.component';

export interface PhotoDialogData {
  /** « Ma photo », « Photo de Jean Dupont »… */
  title: string;
  /** Nom de la personne (initiales si pas de photo). */
  name: string;
  photoUrl: string | null;
  /** Envoie la photo (déjà réduite) ; les erreurs remontent à la fenêtre. */
  upload: (photo: Blob) => Promise<unknown>;
  remove: () => Promise<unknown>;
}

/**
 * Fenêtre « Photo » (D35) : aperçu, choisir une photo (réduite à 512 px en JPEG avant l'envoi),
 * retirer la photo. Se ferme avec le message de succès.
 */
@Component({
  selector: 'kp-photo-dialog',
  imports: [DialogShellComponent, AvatarComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-dialog-shell
      titleId="photo-title"
      [title]="data.title"
      subtitle="JPEG, PNG ou WebP. La photo est réduite avant l'envoi et reste privée à la console."
      icon="user"
    >
      <div class="ph">
        <kp-avatar [src]="data.photoUrl" [name]="data.name" [size]="120" />
        <div class="ph__actions">
          <label
            class="btn btn--primary btn--sm ph__file"
            for="ph-input"
            [class.is-busy]="busy()"
            [attr.aria-disabled]="busy() || null"
          >
            @if (busy()) {
              <kp-spinner />
            }
            {{ data.photoUrl ? 'Changer la photo' : 'Choisir une photo' }}
          </label>
          <input
            id="ph-input"
            type="file"
            class="visually-hidden"
            [accept]="accept"
            [disabled]="busy()"
            (change)="pick($event)"
          />
          @if (data.photoUrl) {
            <button
              type="button"
              class="link-button link-button--danger"
              [disabled]="busy()"
              (click)="removePhoto()"
            >
              Retirer la photo
            </button>
          }
        </div>
      </div>

      <ng-container ngProjectAs="[dialogFooter]">
        <button type="button" class="btn btn--secondary" (click)="ref.close()">Fermer</button>
      </ng-container>
    </kp-dialog-shell>
  `,
  styles: `
    .ph {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 24px;
    }
    .ph__actions {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 10px;
    }
    .ph__file {
      cursor: pointer;
    }
    .ph__file.is-busy {
      pointer-events: none;
      opacity: 0.7;
    }
    .ph:has(input:focus-visible) .ph__file {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
  `,
})
export class PhotoDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<PhotoDialogData>(DIALOG_DATA);
  private readonly snackbar = inject(SnackbarService);
  readonly accept = ACCOUNT_PHOTO_TYPES.join(',');
  readonly busy = signal(false);

  async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!(ACCOUNT_PHOTO_TYPES as readonly string[]).includes(file.type)) {
      this.snackbar.error('Format non pris en charge : JPEG, PNG ou WebP.');
      return;
    }
    this.busy.set(true);
    try {
      const photo = await downscaleImage(file);
      if (photo.size > ACCOUNT_PHOTO_MAX_BYTES) {
        this.snackbar.error('Photo trop lourde : 1 Mo au plus.');
        return;
      }
      await this.data.upload(photo);
      this.ref.close('Photo enregistrée.');
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.busy.set(false);
    }
  }

  async removePhoto(): Promise<void> {
    this.busy.set(true);
    try {
      await this.data.remove();
      this.ref.close('Photo retirée.');
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.busy.set(false);
    }
  }
}
