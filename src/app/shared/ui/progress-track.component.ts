import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from './icon.component';

export type ProgressState = 'done' | 'current' | 'failed' | 'todo';
export interface ProgressStep {
  label: string;
  state: ProgressState;
}

/** Suivi d'une opération en étapes (faite, en cours, à venir). */
@Component({
  selector: 'kp-progress-track',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="pt" [class.pt--pulse]="pulse()" [attr.aria-label]="label()">
      @for (s of steps(); track s.label; let last = $last) {
        <li
          class="pt__step is-{{ s.state }}"
          [attr.aria-current]="s.state === 'current' ? 'step' : null"
        >
          <span class="pt__dot" aria-hidden="true">
            @if (s.state === 'done') {
              <kp-icon name="check" [size]="12" [stroke]="3" />
            } @else if (s.state === 'failed') {
              !
            }
          </span>
          <span class="pt__label">{{ s.label }}</span>
          @if (!last) {
            <span class="pt__bar" aria-hidden="true"></span>
          }
        </li>
      }
    </ol>
  `,
  styles: `
    :host {
      display: block;
    }
    .pt {
      list-style: none;
      margin: 12px 0 4px;
      padding: 0;
      display: flex;
    }
    .pt__step {
      position: relative;
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      font-size: 12.5px;
      line-height: 1.3;
      text-align: center;
      color: var(--text-muted);
    }
    .pt__dot {
      position: relative;
      z-index: 1;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      background: var(--surface);
      border: 2px solid var(--border);
    }
    .pt__bar {
      position: absolute;
      top: 11px;
      left: calc(50% + 16px);
      right: calc(-50% + 16px);
      height: 2px;
      border-radius: 2px;
      background: var(--border);
    }
    .is-done .pt__dot {
      background: var(--success-btn);
      border-color: var(--success-btn);
    }
    .is-done .pt__bar {
      background: var(--success-btn);
    }
    .is-current .pt__dot {
      border-color: var(--primary);
      box-shadow: 0 0 0 4px var(--primary-soft);
    }
    .is-failed .pt__dot {
      font-size: 13px;
      font-weight: 800;
      background: var(--danger-strong);
      border-color: var(--danger-strong);
    }
    .is-current .pt__label,
    .is-failed .pt__label {
      color: var(--text);
      font-weight: 600;
    }
    .pt--pulse .is-current .pt__dot::after {
      content: '';
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--primary);
      animation: pt-pulse 1.4s ease-in-out infinite;
    }
    @keyframes pt-pulse {
      0%,
      100% {
        transform: scale(1);
        opacity: 1;
      }
      50% {
        transform: scale(0.55);
        opacity: 0.5;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .pt--pulse .is-current .pt__dot::after {
        animation: none;
      }
    }
  `,
})
export class ProgressTrackComponent {
  readonly steps = input.required<readonly ProgressStep[]>();
  readonly label = input('Avancement');
  /** Point de l'étape en cours animé (attente d'une réponse). */
  readonly pulse = input(false);
}
