import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'dashboard'
  | 'users'
  | 'id-card'
  | 'coins'
  | 'toggles'
  | 'user-cog'
  | 'shield'
  | 'list'
  | 'headset'
  | 'file'
  | 'user'
  | 'user-plus'
  | 'currency'
  | 'check'
  | 'alert'
  | 'lock'
  | 'clock'
  | 'logout'
  | 'nfc'
  | 'store'
  | 'arrow-right'
  | 'trend'
  | 'bell'
  | 'calendar'
  | 'plus'
  | 'chevron-right'
  | 'chevron-down'
  | 'home'
  | 'card'
  | 'phone'
  | 'bitcoin'
  | 'swap'
  | 'shield-check'
  | 'bars'
  | 'settings'
  | 'send'
  | 'qr'
  | 'copy'
  | 'share'
  | 'trash'
  | 'pencil'
  | 'eye'
  | 'eye-off'
  | 'arrow-down'
  | 'arrow-up'
  | 'search';

/**
 * Icônes au trait (24 × 24), couleur du texte courant. Décoratives : le libellé voisin porte le sens.
 */
@Component({
  selector: 'kp-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none">
      <g
        stroke="currentColor"
        [attr.stroke-width]="stroke()"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        @switch (name()) {
          @case ('dashboard') {
            <rect x="3" y="3" width="7" height="9" rx="1.5" />
            <rect x="14" y="3" width="7" height="5" rx="1.5" />
            <rect x="14" y="12" width="7" height="9" rx="1.5" />
            <rect x="3" y="16" width="7" height="5" rx="1.5" />
          }
          @case ('users') {
            <circle cx="9" cy="8" r="3.5" />
            <path d="M2.5 20v-.5A5.5 5.5 0 0 1 8 14h2a5.5 5.5 0 0 1 5.5 5.5v.5" />
            <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14a5 5 0 0 1 3 4.6v1.4" />
          }
          @case ('id-card') {
            <rect x="2.5" y="5" width="19" height="14" rx="2" />
            <circle cx="8.5" cy="11" r="2.2" />
            <path d="M5.5 16.2c.6-1.4 1.7-2.1 3-2.1s2.4.7 3 2.1M14.5 9.5h4M14.5 13h4" />
          }
          @case ('coins') {
            <ellipse cx="9" cy="7" rx="6" ry="2.8" />
            <path d="M3 7v4c0 1.5 2.7 2.8 6 2.8s6-1.3 6-2.8V7" />
            <path
              d="M9 16.6c-3.3 0-6-1.3-6-2.8M15 11.2c3.4 0 6 1.3 6 2.8v3.2c0 1.5-2.6 2.8-6 2.8-1.6 0-3-.3-4.1-.8"
            />
          }
          @case ('toggles') {
            <rect x="2.5" y="4" width="19" height="7" rx="3.5" />
            <circle cx="17.5" cy="7.5" r="1.8" />
            <rect x="2.5" y="13" width="19" height="7" rx="3.5" />
            <circle cx="6.5" cy="16.5" r="1.8" />
          }
          @case ('user-cog') {
            <circle cx="10" cy="8" r="4" />
            <path d="M3 20v-1a6 6 0 0 1 6-6h1.5" />
            <circle cx="17.5" cy="17" r="2.2" />
            <path
              d="M17.5 13.3v1.5M17.5 19.2v1.5M14.3 15.2l1.3.7M19.4 18.1l1.3.7M14.3 18.8l1.3-.7M19.4 15.9l1.3-.7"
            />
          }
          @case ('shield') {
            <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z" />
            <path d="M9 12l2 2 4-4" />
          }
          @case ('list') {
            <rect x="4" y="3" width="16" height="18" rx="2" />
            <path d="M8 8h8M8 12h8M8 16h5" />
          }
          @case ('headset') {
            <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
            <rect x="3" y="14" width="4" height="6" rx="1.5" />
            <rect x="17" y="14" width="4" height="6" rx="1.5" />
            <path d="M19 20c0 1-1.5 1.5-4 1.5h-2" />
          }
          @case ('file') {
            <path d="M6 3h8l4 4v14H6V3Z" />
            <path d="M14 3v4h4M9 12h6M9 16h6" />
          }
          @case ('user') {
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21v-1a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v1" />
          }
          @case ('user-plus') {
            <circle cx="9" cy="8" r="4" />
            <path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M19 8v6M16 11h6" />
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
          @case ('lock') {
            <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
            <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5" />
          }
          @case ('clock') {
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          }
          @case ('nfc') {
            <rect x="3" y="5" width="12" height="14" rx="2" />
            <path d="M7 9.5h4M7 13h2" />
            <path d="M17.5 8.5a5 5 0 0 1 0 7M20 6a8.5 8.5 0 0 1 0 12" />
          }
          @case ('store') {
            <path d="M4 9.5V20h16V9.5" />
            <path
              d="M3 9.5 5 4h14l2 5.5c0 1.4-1.2 2.5-2.7 2.5s-2.6-1.1-2.6-2.5c0 1.4-1.2 2.5-2.7 2.5S9.3 10.9 9.3 9.5c0 1.4-1.2 2.5-2.6 2.5S3 10.9 3 9.5Z"
            />
            <path d="M10 20v-4.5h4V20" />
          }
          @case ('arrow-right') {
            <path d="M5 12h14M13 6l6 6-6 6" />
          }
          @case ('trend') {
            <path d="M3 17l6-6 4 4 8-8" />
            <path d="M15 7h6v6" />
          }
          @case ('bell') {
            <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
            <path d="M10 20.5a2 2 0 0 0 4 0" />
          }
          @case ('calendar') {
            <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
            <path d="M3.5 10h17M8 3v4M16 3v4" />
          }
          @case ('plus') {
            <path d="M12 5v14M5 12h14" />
          }
          @case ('chevron-right') {
            <path d="M9 6l6 6-6 6" />
          }
          @case ('chevron-down') {
            <path d="M6 9l6 6 6-6" />
          }
          @case ('home') {
            <path d="M3.5 11 12 4l8.5 7" />
            <path d="M5.5 9.5V20h4.5v-5.5h4V20h4.5V9.5" />
          }
          @case ('card') {
            <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
            <path d="M2.5 10h19M6.5 15h4" />
          }
          @case ('search') {
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          }
          @case ('phone') {
            <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
            <path d="M10.5 18h3" />
          }
          @case ('bitcoin') {
            <circle cx="12" cy="12" r="9" />
            <path
              d="M9.5 7.5v9M9.5 7.5h3.2a2 2 0 0 1 0 4H9.5h3.8a2.25 2.25 0 0 1 0 4.5H9.5M11 6v1.5M11 16.5V18"
            />
          }
          @case ('send') {
            <path d="M21 3 10.5 13.5" />
            <path d="M21 3 14.5 21l-4-7.5L3 9.5z" />
          }
          @case ('qr') {
            <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1" />
            <rect x="14" y="3.5" width="6.5" height="6.5" rx="1" />
            <rect x="3.5" y="14" width="6.5" height="6.5" rx="1" />
            <path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 20.5h1M20.5 14v1.5" />
          }
          @case ('copy') {
            <rect x="8.5" y="8.5" width="12" height="12" rx="2" />
            <path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" />
          }
          @case ('share') {
            <circle cx="18" cy="5.5" r="2.5" />
            <circle cx="6" cy="12" r="2.5" />
            <circle cx="18" cy="18.5" r="2.5" />
            <path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1" />
          }
          @case ('trash') {
            <path d="M4 7h16M10 11v6M14 11v6M9 7V4.5h6V7" />
            <path d="M6 7l1 13h10l1-13" />
          }
          @case ('pencil') {
            <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
            <path d="m13.5 6.5 4 4" />
          }
          @case ('eye') {
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
          }
          @case ('eye-off') {
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
            <path d="M4 4l16 16" />
          }
          @case ('arrow-down') {
            <path d="M12 5v14M6 13l6 6 6-6" />
          }
          @case ('arrow-up') {
            <path d="M12 19V5M6 11l6-6 6 6" />
          }
          @case ('swap') {
            <path d="M4 8h15l-4-4M20 16H5l4 4" />
          }
          @case ('shield-check') {
            <path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6z" />
            <path d="m8.8 12 2.3 2.3 4.3-4.6" />
          }
          @case ('bars') {
            <path d="M5 20v-6M10 20V9M15 20v-8M20 20V4" />
          }
          @case ('settings') {
            <circle cx="12" cy="12" r="3" />
            <path
              d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
            />
          }
          @case ('logout') {
            <path d="M9 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H9" />
            <path d="M15 8l4 4-4 4M19 12H9" />
          }
        }
      </g>
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-shrink: 0;
    }
  `,
})
export class IconComponent {
  readonly name = input.required<IconName>();
  readonly size = input(20);
  readonly stroke = input(1.8);
}
