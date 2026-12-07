import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { formatLongDate, formatPhone, formatTime } from '../../domain';
import { SpaceStore } from '../../core/space/space.store';
import { IconComponent } from '../../shared/ui/icon.component';
import { SPACE_LABELS } from '../space-display';
import { SpaceSidebarComponent } from './space-sidebar.component';

/** Rafraîchissement de l'horloge de l'en-tête. */
const CLOCK_MS = 30_000;

/**
 * Gabarit des espaces client, agent et marchand (D43, présentation de la console depuis D44) :
 * - écran large (≥ 900 px) : menu bleu nuit à gauche, fixe pendant le défilement ; en-tête blanc
 *   en haut (salutation, date et heure de Kinshasa, titulaire, déconnexion) ; chaque écran a son
 *   titre (kp-page-header) et occupe toute la largeur, comme dans la console ;
 * - petit écran : bouton « Menu » dans l'en-tête, menu en tiroir (fermeture par Échap, clic à
 *   côté ou changement de page).
 */
@Component({
  selector: 'kp-space-layout',
  imports: [RouterOutlet, IconComponent, SpaceSidebarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeMenu(true)' },
  template: `
    <div class="sp-shell" [class.is-menu-open]="menuOpen()">
      <a class="skip-link" href="#contenu">Aller au contenu</a>

      <div class="sp-backdrop" aria-hidden="true" (click)="closeMenu()"></div>
      <kp-space-sidebar id="space-menu" #menu />

      <div class="sp-main">
        <header class="sp-topbar">
          <button
            #menuButton
            type="button"
            class="sp-topbar__menu"
            aria-controls="space-menu"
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
          <span class="sp-topbar__brand">
            <span class="sp-topbar__logo" aria-hidden="true">K</span>
            KinPay Cash
          </span>

          <p class="sp-hello">
            @if (firstName(); as first) {
              Bonjour <strong>{{ first }}</strong>, bienvenue dans votre {{ spaceName() }}.
            } @else {
              Bienvenue dans votre {{ spaceName() }}.
            }
          </p>

          <div class="sp-when">
            <span class="sp-when__icon" aria-hidden="true"
              ><kp-icon name="calendar" [size]="18"
            /></span>
            <span class="sp-when__text">
              <strong>{{ today() }}</strong>
              <span>{{ clock() }}</span>
            </span>
          </div>

          <div class="sp-user">
            <span class="sp-user__avatar" aria-hidden="true">{{ initial() }}</span>
            <span class="sp-user__who">
              <strong>{{ me()?.displayName }}</strong>
              <span>{{ phone() }}</span>
            </span>
            <button
              type="button"
              class="sp-user__logout"
              aria-label="Se déconnecter"
              (click)="logout()"
            >
              <kp-icon name="logout" [size]="18" />
              <span class="sp-user__logout-text">Se déconnecter</span>
            </button>
          </div>
        </header>

        <main class="sp-content" id="contenu" tabindex="-1">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .sp-shell {
      min-height: 100vh;
      display: flex;
      background: var(--bg);
    }
    kp-space-sidebar {
      flex: 0 0 var(--sidebar-width);
      position: sticky;
      top: 0;
      height: 100vh;
      overflow-y: auto;
    }
    .sp-main {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      background:
        radial-gradient(60% 40% at 100% 0%, rgba(29, 91, 214, 0.05) 0%, transparent 70%), var(--bg);
    }
    .sp-topbar {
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
    .sp-topbar__menu,
    .sp-topbar__brand,
    .sp-backdrop {
      display: none;
    }
    .sp-hello {
      flex: 1 1 auto;
      min-width: 0;
      margin: 0;
      font-size: 15px;
      color: var(--text-body);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sp-hello strong {
      color: var(--text);
      font-weight: 700;
    }
    .sp-when {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 6px 14px 6px 7px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
    }
    .sp-when__icon {
      display: inline-flex;
      padding: 7px;
      border-radius: 9px;
      background: var(--primary-soft);
      color: var(--primary);
    }
    .sp-when__text {
      display: flex;
      flex-direction: column;
      line-height: 1.3;
      font-size: 12px;
      color: var(--text-muted);
      white-space: nowrap;
    }
    .sp-when__text strong {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
    }
    .sp-user {
      margin-left: auto;
      padding-left: 12px;
      border-left: 1px solid var(--border);
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .sp-user__avatar {
      flex: none;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      color: #ffffff;
      background: linear-gradient(135deg, #3b7bf0 0%, var(--primary) 60%);
    }
    .sp-user__who {
      display: flex;
      flex-direction: column;
      font-size: 12.5px;
      line-height: 1.3;
      color: var(--text-muted);
      min-width: 0;
    }
    .sp-user__who strong {
      color: var(--text);
      font-size: 14px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sp-user__logout {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 40px;
      padding: 0 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .sp-user__logout:hover {
      border-color: var(--primary);
      color: var(--primary-hover);
    }
    .sp-content {
      flex: 1 1 auto;
      min-width: 0;
      padding-bottom: 32px;
    }
    .sp-content:focus {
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

    // Zone moyenne : la date laisse la place ; petit écran : ni salutation ni date
    @media (max-width: 1180px) {
      .sp-when {
        display: none;
      }
    }
    @media (max-width: 899px) {
      .sp-hello {
        display: none;
      }
      .sp-user {
        padding-left: 0;
        border-left: 0;
      }
      .sp-shell {
        flex-direction: column;
      }
      .sp-topbar {
        min-height: 60px;
        padding: 8px 12px;
      }
      .sp-topbar__menu {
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
      .sp-topbar__brand {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-weight: 700;
        font-size: 16px;
        color: var(--text);
        white-space: nowrap;
      }
      .sp-topbar__logo {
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
      .sp-user__avatar,
      .sp-user__who,
      .sp-user__logout-text {
        display: none;
      }
      kp-space-sidebar {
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
      .is-menu-open kp-space-sidebar {
        transform: none;
        visibility: visible;
      }
      .is-menu-open .sp-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 950;
        background: rgba(11, 31, 68, 0.45);
      }
    }
    @media (max-width: 360px) {
      .sp-topbar__brand {
        display: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      kp-space-sidebar {
        transition: none;
      }
    }
  `,
})
export class SpaceLayoutComponent {
  private readonly store = inject(SpaceStore);
  private readonly injector = inject(Injector);
  private readonly menuButton = viewChild.required<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly menu = viewChild.required<string, ElementRef<HTMLElement>>('menu', {
    read: ElementRef,
  });

  readonly me = this.store.me;
  readonly menuOpen = signal(false);
  readonly phone = computed(() => {
    const me = this.me();
    return me ? formatPhone(me.phone) : '';
  });
  readonly firstName = computed(() => {
    const me = this.me();
    return me?.type === 'MERCHANT' ? null : (me?.firstName ?? null);
  });
  readonly spaceName = computed(() => SPACE_LABELS[this.me()?.type ?? 'CLIENT'].toLowerCase());
  readonly now = signal(new Date());
  readonly today = computed(() => formatLongDate(this.now()));
  readonly clock = computed(() => `${formatTime(this.now())} (UTC+1)`);
  readonly initial = computed(() => (this.me()?.displayName ?? '').trim().charAt(0).toUpperCase());

  constructor() {
    // Le tiroir se ferme dès qu'on change de page.
    const sub = inject(Router)
      .events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.menuOpen.set(false));
    const timer = setInterval(() => this.now.set(new Date()), CLOCK_MS);
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      clearInterval(timer);
    });
  }

  toggleMenu(): void {
    if (this.menuOpen()) {
      this.closeMenu(true);
      return;
    }
    this.menuOpen.set(true);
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

  logout(): Promise<void> {
    return this.store.logout();
  }
}
