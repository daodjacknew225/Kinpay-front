import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DialogShellComponent } from './dialog-shell.component';
import type { DialogIcon, DialogTone } from './dialog-shell.component';

export interface ConfirmData {
  title: string;
  message: string;
  confirmLabel: string;
  icon?: DialogIcon;
  tone?: DialogTone;
  /** Bouton de confirmation rouge (action qui retire quelque chose). */
  danger?: boolean;
}

/** Fenêtre de confirmation générique : se ferme avec true (confirmé) ou undefined. */
@Component({
  selector: 'kp-confirm-dialog',
  imports: [DialogShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-dialog-shell
      titleId="confirm-title"
      [title]="data.title"
      [icon]="data.icon ?? 'alert'"
      [tone]="data.tone ?? 'warning'"
    >
      <p class="confirm__text">{{ data.message }}</p>
      <ng-container ngProjectAs="[dialogFooter]">
        <button type="button" class="btn btn--secondary" cdkFocusInitial (click)="ref.close()">
          Annuler
        </button>
        <button
          type="button"
          class="btn"
          [class.btn--danger]="data.danger"
          [class.btn--primary]="!data.danger"
          (click)="ref.close(true)"
        >
          {{ data.confirmLabel }}
        </button>
      </ng-container>
    </kp-dialog-shell>
  `,
  styles: `
    .confirm__text {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
    }
  `,
})
export class ConfirmDialog {
  readonly ref = inject<DialogRef<boolean>>(DialogRef);
  readonly data = inject<ConfirmData>(DIALOG_DATA);
}
