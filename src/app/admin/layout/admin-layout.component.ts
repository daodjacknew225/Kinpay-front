import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AdminHeaderComponent } from './admin-header.component';
import { AdminSidebarComponent } from './admin-sidebar.component';

/**
 * Gabarit de la console : menu latéral + zone de contenu.
 * - Écran large (≥ 900 px) : menu bleu nuit de 240 px à gauche, fixe pendant le défilement.
 * - En-tête unique (D39) en haut de la zone de contenu, fixe pendant le défilement : salutation,
 *   date, cloche KYC, profil ; le titre de chaque écran est dans la page, en dessous.
 * - Petit écran : l'en-tête porte aussi le bouton « Menu » qui ouvre le menu en tiroir
 *   (fermeture par Échap, clic à côté ou changement de page).
 */
@Component({
  selector: 'kp-admin-layout',
  imports: [RouterOutlet, AdminSidebarComponent, AdminHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeMenu(true)' },
  template: `
    <div class="admin-shell" [class.is-menu-open]="menuOpen()">
      <a class="skip-link" href="#contenu">Aller au contenu</a>

      <div class="admin-backdrop" aria-hidden="true" (click)="closeMenu()"></div>
      <kp-admin-sidebar id="admin-menu" #menu />

      <div class="admin-main">
        <!-- En-tête unique, fixé en haut de tous les écrans (D39) -->
        <header class="admin-topbar">
          <button
            #menuButton
            type="button"
            class="admin-topbar__menu"
            aria-controls="admin-menu"
            [attr.aria-expanded]="menuOpen()"
            (click)="toggleMenu()"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              @if (menuOpen()) {
                <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2" />
              } @else {
                <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" stroke-width="2" />
              }
            </svg>
            <span>Menu</span>
          </button>
          <span class="admin-topbar__brand">
            <span class="admin-topbar__logo" aria-hidden="true">K</span>
            KinPay Cash
          </span>
          <kp-admin-header />
        </header>

        <main class="admin-content" id="contenu" tabindex="-1">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: `
    .admin-shell {
      min-height: 100vh;
      display: flex;
      background: var(--bg);
    }
    kp-admin-sidebar {
      flex: 0 0 var(--sidebar-width);
      position: sticky;
      top: 0;
      height: 100vh;
      overflow-y: auto;
    }
    .admin-main {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    // En-tête unique : reste en haut pendant le défilement de la page
    .admin-topbar {
      position: sticky;
      top: 0;
      z-index: 900;
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 72px;
      padding: 12px 32px;
      background: rgba(255, 255, 255, 0.92);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--border);
      box-shadow: 0 1px 3px rgba(11, 31, 68, 0.05);
    }
    .admin-topbar__menu,
    .admin-topbar__brand,
    .admin-backdrop {
      display: none;
    }
    .admin-content {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .admin-content:focus {
      outline: none;
    }
    .skip-link {
      position: absolute;
      left: 8px;
      top: -48px;
      z-index: 1100;
      padding: 8px 12px;
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      font-weight: 600;
    }
    .skip-link:focus {
      top: 8px;
    }

    @media (max-width: 899px) {
      .admin-shell {
        flex-direction: column;
      }
      .admin-topbar {
        min-height: 60px;
        padding: 8px 12px;
      }
      .admin-topbar__menu {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        height: 40px;
        padding: 0 12px;
        border: 1px solid var(--border);
        border-radius: var(--radius-sm);
        background: var(--surface);
        color: var(--text);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }
      .admin-topbar__brand {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-weight: 700;
        font-size: 16px;
        color: var(--text);
        white-space: nowrap;
        min-width: 0;
      }
      .admin-topbar__logo {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        background: linear-gradient(135deg, #3b7bf0 0%, var(--primary) 55%, #1747a8 100%);
        color: #ffffff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 14px;
      }
      kp-admin-sidebar {
        position: fixed;
        top: 0;
        bottom: 0;
        left: 0;
        z-index: 1000;
        width: min(300px, 85vw);
        height: auto;
        transform: translateX(-100%);
        visibility: hidden;
        transition:
          transform 0.2s ease,
          visibility 0.2s;
        box-shadow: var(--shadow-menu);
      }
      .is-menu-open kp-admin-sidebar {
        transform: none;
        visibility: visible;
      }
      .is-menu-open .admin-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 950;
        background: rgba(11, 31, 68, 0.45);
      }
    }
    @media (max-width: 420px) {
      .admin-topbar__brand {
        display: none;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      kp-admin-sidebar {
        transition: none;
      }
    }
  `,
})
export class AdminLayoutComponent {
  private readonly injector = inject(Injector);
  private readonly menuButton = viewChild.required<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly menu = viewChild.required<string, ElementRef<HTMLElement>>('menu', {
    read: ElementRef,
  });

  readonly menuOpen = signal(false);

  constructor() {
    // Le tiroir se ferme dès qu'on change de page.
    const sub = inject(Router)
      .events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.menuOpen.set(false));
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  toggleMenu(): void {
    if (this.menuOpen()) {
      this.closeMenu(true);
      return;
    }
    this.menuOpen.set(true);
    // Le focus entre dans le menu (clavier, lecteurs d'écran)
    afterNextRender(
      () => this.menu().nativeElement.querySelector<HTMLElement>('a, button')?.focus(),
      { injector: this.injector },
    );
  }

  closeMenu(restoreFocus = false): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    if (restoreFocus) this.menuButton().nativeElement.focus();
  }
}
