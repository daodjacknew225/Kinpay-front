import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

export type DialogIcon = 'user-plus' | 'user' | 'shield' | 'currency' | 'check' | 'alert';
export type DialogTone = 'primary' | 'success' | 'warning' | 'danger';

/**
 * Habillage commun des fenêtres : en-tête (pastille d'icône, titre, sous-titre, bouton « Fermer »),
 * corps qui défile si besoin, pied gris pour les boutons.
 * Contenu projeté : le corps par défaut, [dialogHeaderExtra] sous le titre, [dialogFooter] en pied.
 */
@Component({
  selector: 'kp-dialog-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="dlg__header">
      <div class="dlg__icon" [class]="'dlg__icon dlg__icon--' + tone()" aria-hidden="true">
        @if (photoUrl(); as src) {
          <img class="dlg__photo" [src]="src" alt="" />
        } @else if (initials(); as letters) {
          <span class="dlg__initials">{{ letters }}</span>
        } @else {
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
            <g
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              @switch (icon()) {
                @case ('user-plus') {
                  <circle cx="9" cy="8" r="4" />
                  <path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M19 8v6M16 11h6" />
                }
                @case ('user') {
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21v-1a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v1" />
                }
                @case ('shield') {
                  <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z" />
                  <path d="M9 12l2 2 4-4" />
                }
                @case ('currency') {
                  <circle cx="12" cy="12" r="9" />
                  <path
                    d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1.1 1.7 2.5 2 2.5.9 2.5 2-1.1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5V8M12 16v1.5"
                  />
                }
                @case ('check') {
                  <circle cx="12" cy="12" r="9" />
                  <path d="M8 12.5l2.5 2.5L16 9.5" />
                }
                @case ('alert') {
                  <path d="M12 3 2 20h20L12 3Z" />
                  <path d="M12 10v4M12 17.5v.01" />
                }
              }
            </g>
          </svg>
        }
      </div>
      <div class="dlg__titles">
        <h2 class="dlg__title" [id]="titleId()">{{ title() }}</h2>
        @if (subtitle()) {
          <p class="dlg__subtitle">{{ subtitle() }}</p>
        }
        <ng-content select="[dialogHeaderExtra]" />
      </div>
      <button type="button" class="dlg__close" aria-label="Fermer la fenêtre" (click)="close()">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </header>

    <div class="dlg__body">
      <ng-content />
    </div>

    <footer class="dlg__footer">
      <ng-content select="[dialogFooter]" />
    </footer>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      max-height: calc(100vh - 32px);
    }
    .dlg__header {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      padding: 22px 24px 18px;
      border-bottom: 1px solid var(--divider);
      background: linear-gradient(180deg, var(--primary-soft) 0%, var(--surface) 100%);
    }
    .dlg__icon {
      flex-shrink: 0;
      width: 44px;
      height: 44px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: inset 0 0 0 1px rgba(11, 31, 68, 0.06);
    }
    .dlg__icon--primary {
      background: var(--primary);
      color: #ffffff;
    }
    .dlg__icon--success {
      background: var(--success-bg);
      color: var(--success-text);
    }
    .dlg__icon--warning {
      background: var(--warning-bg);
      color: var(--warning-text);
    }
    .dlg__icon--danger {
      background: var(--danger-bg);
      color: var(--danger-text);
    }
    .dlg__photo {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: inherit;
    }
    .dlg__initials {
      font-weight: 700;
      font-size: 15px;
      letter-spacing: 0.02em;
    }
    .dlg__titles {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding-top: 2px;
    }
    .dlg__title {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      line-height: 1.3;
      overflow-wrap: anywhere;
    }
    .dlg__subtitle {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.5;
      color: var(--text-muted);
    }
    .dlg__close {
      flex-shrink: 0;
      width: 34px;
      height: 34px;
      margin: -4px -6px 0 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--text-muted);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 0.15s;
    }
    .dlg__close:hover {
      background: rgba(11, 31, 68, 0.08);
      color: var(--text);
    }
    .dlg__body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      padding: 20px 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .dlg__footer {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 12px;
      padding: 14px 24px;
      background: var(--bg);
      border-top: 1px solid var(--divider);
    }
    .dlg__footer:empty {
      display: none;
    }
    @media (max-width: 480px) {
      .dlg__header {
        padding: 18px 16px 14px;
      }
      .dlg__body {
        padding: 16px;
      }
      .dlg__footer {
        padding: 12px 16px;
      }
    }
  `,
})
export class DialogShellComponent {
  private readonly ref = inject(DialogRef, { optional: true });

  readonly title = input.required<string>();
  /** Identifiant du titre (relié à la fenêtre par ariaLabelledBy). */
  readonly titleId = input.required<string>();
  readonly subtitle = input<string | null>(null);
  readonly icon = input<DialogIcon>('check');
  readonly tone = input<DialogTone>('primary');
  /** Initiales affichées à la place de l'icône (fiche d'un administrateur). */
  readonly initials = input<string | null>(null);
  /** Photo de la personne (prioritaire sur les initiales). */
  readonly photoUrl = input<string | null>(null);

  close(): void {
    this.ref?.close();
  }
}
