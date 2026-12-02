import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { IconComponent } from './icon.component';
import { SnackbarService } from './snackbar.service';

/**
 * Bandeau de notification en bas de l'écran (snackbar). Annoncé aux lecteurs d'écran :
 * la zone live reste dans la page, seul son contenu change.
 */
@Component({
  selector: 'kp-snackbar',
  imports: [IconComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!--
      Couche supérieure du navigateur (popover) : au-dessus des fenêtres du CDK, qui y sont aussi.
      Deux zones annoncées : réussites (polie), erreurs (prioritaire).
    -->
    <div class="snackbar-layer" popover="manual" #layer>
      <div class="snackbar-zone" role="status" aria-live="polite">
        @if (snackbar.current(); as s) {
          @if (s.kind !== 'error') {
            <ng-container *ngTemplateOutlet="bar; context: { $implicit: s }" />
          }
        }
      </div>
      <div class="snackbar-zone" role="alert" aria-live="assertive">
        @if (snackbar.current(); as s) {
          @if (s.kind === 'error') {
            <ng-container *ngTemplateOutlet="bar; context: { $implicit: s }" />
          }
        }
      </div>
    </div>

    <ng-template #bar let-s>
      <div [class]="'snackbar snackbar--' + s.kind">
        <span class="snackbar__icon">
          <kp-icon [name]="s.kind === 'error' ? 'alert' : 'check'" [size]="18" />
        </span>
        <span class="snackbar__text">{{ s.text }}</span>
        <button
          type="button"
          class="snackbar__close"
          aria-label="Fermer le message"
          (click)="snackbar.dismiss()"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </div>
    </ng-template>
  `,
  styles: `
    .snackbar-layer {
      /* Remise à zéro du style par défaut d'un popover */
      inset: auto;
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      overflow: visible;
      color: inherit;
      position: fixed;
      left: 50%;
      bottom: 24px;
      top: auto;
      right: auto;
      transform: translateX(-50%);
      width: max-content;
      max-width: calc(100vw - 32px);
      pointer-events: none;
    }
    .snackbar-zone {
      display: contents;
    }
    .snackbar {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 12px 12px 16px;
      border-radius: 14px;
      background: #0d2350;
      color: #ffffff;
      font-size: 14px;
      font-weight: 500;
      line-height: 1.4;
      box-shadow:
        0 16px 40px rgba(11, 31, 68, 0.35),
        0 2px 6px rgba(11, 31, 68, 0.2);
      pointer-events: auto;
      animation: kp-snackbar-in 0.2s ease-out;
    }
    .snackbar__icon {
      flex-shrink: 0;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .snackbar--success .snackbar__icon {
      background: rgba(34, 197, 94, 0.2);
      color: #6ee7a1;
    }
    .snackbar--error {
      background: #5c1410;
    }
    .snackbar--error .snackbar__icon {
      background: rgba(239, 68, 68, 0.2);
      color: #fca5a5;
    }
    .snackbar--info .snackbar__icon {
      background: rgba(96, 165, 250, 0.2);
      color: #93c5fd;
    }
    .snackbar__close {
      flex-shrink: 0;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: rgba(255, 255, 255, 0.7);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .snackbar__close:hover {
      background: rgba(255, 255, 255, 0.12);
      color: #ffffff;
    }
    @keyframes kp-snackbar-in {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .snackbar {
        animation: none;
      }
    }
    @media (max-width: 480px) {
      .snackbar-layer {
        bottom: 16px;
        width: calc(100vw - 32px);
      }
    }
  `,
})
export class SnackbarComponent {
  readonly snackbar = inject(SnackbarService);
  private readonly layer = viewChild.required<ElementRef<HTMLElement>>('layer');

  constructor() {
    // À chaque message, la couche repasse au premier plan (devant une fenêtre ouverte entre-temps).
    effect(() => {
      const current = this.snackbar.current();
      const el = this.layer().nativeElement;
      if (typeof el.showPopover !== 'function') return; // navigateur ou tests sans API popover
      if (el.matches(':popover-open')) el.hidePopover();
      if (current) el.showPopover();
    });
  }
}
