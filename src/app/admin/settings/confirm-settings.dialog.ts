import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';

export interface SettingChange {
  section: string;
  label: string;
  before: string;
  after: string;
}

/** Fenêtre de confirmation des paramètres : chaque ancienne et nouvelle valeur (SPECS §2, écran 7). */
@Component({
  selector: 'kp-confirm-settings-dialog',
  imports: [DialogShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-dialog-shell
      titleId="confirm-settings-title"
      title="Confirmer les modifications"
      subtitle="Vérifiez les valeurs avant de les enregistrer. Chaque modification est inscrite au journal d'audit."
      icon="check"
      tone="success"
    >
      @for (group of groups; track group.section) {
        <section class="changes" [attr.aria-label]="group.section">
          <h3 class="changes__title">{{ group.section }}</h3>
          <div class="changes__frame">
            <table class="table table--compact changes__table">
              <thead>
                <tr>
                  <th scope="col">Élément</th>
                  <th scope="col">Avant</th>
                  <th scope="col">Après</th>
                </tr>
              </thead>
              <tbody>
                @for (c of group.items; track c.label) {
                  <tr>
                    <td>{{ c.label }}</td>
                    <td class="changes__before">{{ c.before }}</td>
                    <td class="changes__after">{{ c.after }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      <ng-container ngProjectAs="[dialogFooter]">
        <button type="button" class="btn btn--secondary" (click)="ref.close(false)">Annuler</button>
        <button type="button" class="btn btn--primary" cdkFocusInitial (click)="ref.close(true)">
          {{ confirmLabel }}
        </button>
      </ng-container>
    </kp-dialog-shell>
  `,
  styles: `
    .changes {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .changes__title {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--text-muted);
      margin: 0;
    }
    .changes__frame {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      overflow: hidden;
    }
    .changes__after {
      color: var(--success-text);
    }
    .changes__table td {
      vertical-align: top;
    }
    .changes__before {
      color: var(--text-muted);
      text-decoration: line-through;
      white-space: nowrap;
    }
    .changes__after {
      font-weight: 600;
      white-space: nowrap;
    }
  `,
})
export class ConfirmSettingsDialog {
  readonly ref = inject<DialogRef<boolean>>(DialogRef);
  private readonly changes = inject<SettingChange[]>(DIALOG_DATA);

  readonly groups = [...new Set(this.changes.map((c) => c.section))].map((section) => ({
    section,
    items: this.changes.filter((c) => c.section === section),
  }));
  readonly confirmLabel =
    this.changes.length === 1
      ? 'Enregistrer la modification'
      : `Enregistrer les ${this.changes.length} modifications`;
}
