import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Roue de chargement (décorative : l'état est annoncé par le texte voisin ou aria-busy).
 * Prend la couleur du texte : blanche dans un bouton principal, bleue ailleurs.
 */
@Component({
  selector: 'kp-spinner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="3" opacity="0.25" />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        stroke-width="3"
        stroke-linecap="round"
      />
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-shrink: 0;
    }
    svg {
      animation: kp-spin 0.8s linear infinite;
    }
    @keyframes kp-spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      svg {
        animation-duration: 2.4s;
      }
    }
  `,
})
export class SpinnerComponent {
  /** Taille en pixels (16 dans un bouton, 20 ou plus pour un bloc). */
  readonly size = input(16);
}
