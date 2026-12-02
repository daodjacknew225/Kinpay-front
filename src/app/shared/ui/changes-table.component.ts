import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface ValueChange {
  /** Groupe affiché en titre (« Taux de change », « Frais »…). */
  section: string;
  label: string;
  before: string;
  after: string;
}

/** Récapitulatif « avant → après » montré avant d'enregistrer (SPECS §2, écran 7). */
@Component({
  selector: 'kp-changes-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (group of groups(); track group.section) {
      <section class="changes" [attr.aria-label]="group.section">
        <h3 class="changes__title">{{ group.section }}</h3>
        <div class="changes__frame">
          <table class="table table--compact">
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
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .changes {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .changes__title {
      margin: 0;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--text-muted);
    }
    .changes__frame {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      overflow: hidden;
    }
    td {
      vertical-align: top;
    }
    .changes__before {
      color: var(--text-muted);
      text-decoration: line-through;
      white-space: nowrap;
    }
    .changes__after {
      font-weight: 600;
      color: var(--success-text);
      white-space: nowrap;
    }
  `,
})
export class ChangesTableComponent {
  readonly changes = input.required<ValueChange[]>();
  readonly groups = computed(() =>
    [...new Set(this.changes().map((c) => c.section))].map((section) => ({
      section,
      items: this.changes().filter((c) => c.section === section),
    })),
  );
}
