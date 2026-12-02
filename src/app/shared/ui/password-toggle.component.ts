import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

/**
 * Bouton « œil » placé dans un champ mot de passe : affiche ou masque la saisie.
 * Usage : <div class="password-field"><input #pwd type="password" … /><kp-password-toggle [field]="pwd" /></div>
 */
@Component({
  selector: 'kp-password-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="password-toggle"
      aria-label="Afficher le mot de passe"
      [attr.aria-pressed]="visible()"
      [attr.aria-controls]="field().id || null"
      (click)="toggle()"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none">
        <path
          d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linejoin="round"
        />
        <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8" />
        @if (visible()) {
          <path d="M4 4l16 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        }
      </svg>
    </button>
  `,
  styles: `
    :host {
      position: absolute;
      top: 50%;
      right: 6px;
      transform: translateY(-50%);
      display: flex;
    }
    .password-toggle {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
    }
    .password-toggle:hover {
      color: var(--text);
      background: var(--bg);
    }
  `,
})
export class PasswordToggleComponent {
  /** Champ mot de passe contrôlé. */
  readonly field = input.required<HTMLInputElement>();
  readonly visible = signal(false);

  toggle(): void {
    const next = !this.visible();
    this.visible.set(next);
    this.field().type = next ? 'text' : 'password';
  }
}
