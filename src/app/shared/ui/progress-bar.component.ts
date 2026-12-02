import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
} from '@angular/router';
import { LoadingService } from '../../core/loading/loading.service';

/** Délai avant d'afficher la barre : une réponse rapide ne fait pas clignoter l'écran. */
const SHOW_DELAY_MS = 150;

/**
 * Fine barre de progression en haut de l'écran, pendant les appels à l'API et les changements de page.
 * Décorative (aria-hidden) : chaque écran annonce lui-même son état (boutons, aria-busy).
 */
@Component({
  selector: 'kp-progress-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @if (visible()) {
      <div class="progress"><div class="progress__bar"></div></div>
    }
  `,
  styles: `
    .progress {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 2000;
      height: 3px;
      overflow: hidden;
      background: var(--primary-soft);
    }
    .progress__bar {
      width: 40%;
      height: 100%;
      background: var(--primary);
      border-radius: 0 3px 3px 0;
      animation: kp-progress 1.1s ease-in-out infinite;
    }
    @keyframes kp-progress {
      from {
        transform: translateX(-100%);
      }
      to {
        transform: translateX(250%);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .progress__bar {
        width: 100%;
        animation: none;
        opacity: 0.7;
      }
    }
  `,
})
export class ProgressBarComponent {
  private readonly loading = inject(LoadingService);
  readonly visible = signal(false);

  constructor() {
    // Changement de page (chargement des écrans à la demande) : compté comme une requête
    const sub = inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationStart) this.loading.start();
      if (
        e instanceof NavigationEnd ||
        e instanceof NavigationCancel ||
        e instanceof NavigationError
      ) {
        this.loading.stop();
      }
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      clearTimeout(timer);
      if (this.loading.active()) {
        timer = setTimeout(() => this.visible.set(true), SHOW_DELAY_MS);
      } else {
        this.visible.set(false);
      }
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(timer);
      sub.unsubscribe();
    });
  }
}
