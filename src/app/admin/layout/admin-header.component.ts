import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatLongDate, formatTime } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { IconComponent } from '../../shared/ui/icon.component';
import { ProfileMenuComponent } from '../../shared/ui/profile-menu.component';

/** Rafraîchissement de l'horloge. */
const CLOCK_MS = 30_000;

/**
 * En-tête unique de la console (D39), identique sur tous les écrans et fixé en haut : salutation,
 * date et heure de Kinshasa, cloche des dossiers KYC en attente (avec « Validation KYC : voir »),
 * administrateur connecté. Le titre de chaque écran est en dessous, dans la page.
 */
@Component({
  selector: 'kp-admin-header',
  imports: [RouterLink, IconComponent, ProfileMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="hdr__hello">
      @if (firstName(); as first) {
        Bonjour <strong>{{ first }}</strong>, bienvenue sur KinPay Cash Admin.
      } @else {
        Bienvenue sur KinPay Cash Admin.
      }
    </p>
    <div class="hdr__tools">
      <div class="hdr__when">
        <span class="hdr__when-icon"><kp-icon name="calendar" [size]="18" /></span>
        <span class="hdr__when-text">
          <strong>{{ today() }}</strong>
          <span>{{ clock() }}</span>
        </span>
      </div>
      @if (kycPending() !== null) {
        <a
          class="hdr__bell"
          routerLink="/admin/kyc"
          [attr.aria-label]="bellLabel()"
          [title]="bellLabel()"
        >
          <kp-icon name="bell" [size]="20" />
          @if (kycPending()) {
            <span class="hdr__bell-count" aria-hidden="true">{{
              kycPending()! > 99 ? '99+' : kycPending()
            }}</span>
          }
        </a>
      }
      <kp-profile-menu />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 16px;
      min-width: 0;
      flex: 1;
    }
    .hdr__hello {
      flex: 1;
      min-width: 0;
      margin: 0;
      font-size: 15px;
      color: var(--text-body);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;

      strong {
        color: var(--text);
        font-weight: 700;
      }
    }
    .hdr__tools {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-left: auto;
    }
    .hdr__when {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 6px 14px 6px 7px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
    }
    .hdr__when-icon {
      display: inline-flex;
      padding: 7px;
      border-radius: 9px;
      background: var(--primary-soft);
      color: var(--primary);
    }
    .hdr__when-text {
      display: flex;
      flex-direction: column;
      line-height: 1.3;
      font-size: 12px;
      color: var(--text-muted);
      white-space: nowrap;

      strong {
        font-size: 13px;
        font-weight: 600;
        color: var(--text);
      }
    }
    .hdr__bell {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 46px;
      height: 46px;
      flex: none;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      color: var(--text-body);
      transition:
        border-color 0.15s,
        color 0.15s;

      &:hover {
        border-color: rgba(29, 91, 214, 0.35);
        color: var(--primary);
      }

      &:focus-visible {
        outline: 2px solid var(--primary);
        outline-offset: 2px;
      }
    }
    .hdr__bell-count {
      position: absolute;
      top: -6px;
      right: -6px;
      min-width: 20px;
      height: 20px;
      padding: 0 5px;
      border: 2px solid var(--surface);
      border-radius: var(--radius-pill);
      background: var(--danger-strong);
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      line-height: 16px;
      text-align: center;
    }
    // Zone moyenne : la date laisse la place ; petit écran : ni salutation ni date
    @media (max-width: 1180px) {
      .hdr__when {
        display: none;
      }
    }
    @media (max-width: 899px) {
      .hdr__hello {
        display: none;
      }
      .hdr__bell {
        width: 40px;
        height: 40px;
      }
    }
  `,
})
export class AdminHeaderComponent {
  private readonly store = inject(AuthStore);

  readonly now = signal(new Date());
  readonly firstName = computed(() => this.store.me()?.firstName ?? null);
  readonly today = computed(() => formatLongDate(this.now()));
  readonly clock = computed(() => `${formatTime(this.now())} (UTC+1)`);
  /** null sans « Validation KYC : voir » (la cloche n'apparaît pas). */
  readonly kycPending = computed(() =>
    this.store.can('KYC') ? (this.store.me()?.counters.kycPending ?? 0) : null,
  );
  readonly bellLabel = computed(() => {
    const n = this.kycPending() ?? 0;
    return n ? `${n} dossier${n > 1 ? 's' : ''} KYC en attente` : 'Aucun dossier KYC en attente';
  });

  constructor() {
    const timer = setInterval(() => this.now.set(new Date()), CLOCK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
