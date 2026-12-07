import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../../shared/ui/icon.component';
import type { IconName } from '../../shared/ui/icon.component';

export interface AuthShellPoint {
  icon: IconName;
  text: string;
}

const ADMIN_POINTS: AuthShellPoint[] = [
  { icon: 'shield', text: 'Accès selon le rôle de chaque administrateur' },
  { icon: 'list', text: "Journal d'audit infalsifiable" },
  { icon: 'lock', text: 'Compte bloqué 30 minutes après 5 essais incorrects' },
];

/**
 * Gabarit des écrans d'accès (Login.dc.html) : panneau bleu nuit à gauche, carte de formulaire à droite.
 * Utilisé par la connexion, le mot de passe oublié, la réinitialisation et le changement forcé ;
 * textes de la console par défaut, remplacés pour les espaces des titulaires (D43).
 * Finition « relief doux » commune à la console (D26).
 */
@Component({
  selector: 'kp-auth-shell',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth">
      <aside class="auth__aside">
        <div class="auth__glow" aria-hidden="true"></div>
        <div class="auth__brand">
          <div class="auth__logo" aria-hidden="true">K</div>
          <span class="auth__name">KinPay Cash</span>
          <span class="auth__tag">{{ tag() }}</span>
        </div>
        <div class="auth__pitch">
          <h1 class="auth__title">{{ heading() }}</h1>
          <p class="auth__text">{{ text() }}</p>
          <ul class="auth__points">
            @for (point of points(); track point.text) {
              <li>
                <span class="auth__point-icon"><kp-icon [name]="point.icon" [size]="18" /></span>
                {{ point.text }}
              </li>
            }
          </ul>
        </div>
        <span class="auth__copy">© 2026 KinPay Cash · Kinshasa, RDC</span>
      </aside>
      <main class="auth__main">
        <section class="auth__card">
          <div class="auth__badge" aria-hidden="true">
            <kp-icon [name]="badge()" [size]="22" />
          </div>
          <ng-content />
        </section>
      </main>
    </div>
  `,
  styles: `
    .auth {
      min-height: 100vh;
      display: flex;
      flex-wrap: wrap;
      background: var(--bg);
    }
    .auth__aside {
      position: relative;
      overflow: hidden;
      flex: 1 1 360px;
      color: #ffffff;
      padding: 48px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 40px;
      background:
        radial-gradient(90% 55% at 0% 0%, rgba(29, 91, 214, 0.35) 0%, transparent 60%),
        linear-gradient(180deg, #0d2350 0%, var(--navy) 50%, #081833 100%);
    }
    .auth__glow {
      position: absolute;
      right: -120px;
      bottom: -120px;
      width: 360px;
      height: 360px;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(59, 123, 240, 0.35) 0%, transparent 65%);
      pointer-events: none;
    }
    .auth__brand,
    .auth__pitch,
    .auth__copy {
      position: relative;
    }
    .auth__brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .auth__logo {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      background: linear-gradient(135deg, #3b7bf0 0%, var(--primary) 55%, #1747a8 100%);
      box-shadow: 0 8px 20px rgba(29, 91, 214, 0.5);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 20px;
    }
    .auth__name {
      white-space: nowrap;
      font-weight: 700;
      font-size: 22px;
      letter-spacing: -0.01em;
    }
    .auth__tag {
      white-space: nowrap;
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #bcd0f7;
      background: rgba(29, 91, 214, 0.25);
      border: 1px solid rgba(120, 160, 240, 0.35);
      border-radius: 999px;
      padding: 2px 8px;
    }
    .auth__pitch {
      display: flex;
      flex-direction: column;
      gap: 16px;
      max-width: 440px;
    }
    .auth__title {
      font-size: 36px;
      line-height: 1.15;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .auth__text {
      font-size: 16px;
      line-height: 1.6;
      color: var(--navy-text);
    }
    .auth__points {
      list-style: none;
      margin: 8px 0 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
      font-size: 14px;
      color: #dbe4f5;
    }
    .auth__points li {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .auth__point-icon {
      flex-shrink: 0;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #bcd0f7;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.1);
    }
    .auth__copy {
      font-size: 13px;
      color: var(--navy-heading);
    }
    .auth__main {
      flex: 999 1 560px;
      min-width: 0;
      padding: 48px 32px;
      display: flex;
      flex-wrap: wrap;
      gap: 32px;
      align-items: center;
      justify-content: center;
      background:
        radial-gradient(60% 50% at 100% 0%, rgba(29, 91, 214, 0.08) 0%, transparent 70%),
        radial-gradient(50% 40% at 0% 100%, rgba(29, 91, 214, 0.05) 0%, transparent 70%), var(--bg);
    }
    .auth__card {
      flex: 0 1 420px;
      background: var(--surface);
      border: 1px solid rgba(11, 31, 68, 0.07);
      border-radius: 20px;
      padding: 36px 32px 32px;
      display: flex;
      flex-direction: column;
      gap: 20px;
      box-shadow:
        0 2px 4px rgba(11, 31, 68, 0.04),
        0 24px 48px rgba(11, 31, 68, 0.1);
      animation: kp-auth-in 0.25s ease-out;
    }
    .auth__badge {
      width: 50px;
      height: 50px;
      border-radius: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      background: linear-gradient(135deg, #3b7bf0 0%, var(--primary) 55%, #1747a8 100%);
      box-shadow: 0 10px 22px rgba(29, 91, 214, 0.3);
      margin-bottom: -4px;
    }
    @keyframes kp-auth-in {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .auth__card {
        animation: none;
      }
    }
    @media (max-width: 640px) {
      .auth__aside {
        padding: 28px 24px;
        gap: 20px;
      }
      .auth__title {
        font-size: 26px;
      }
      .auth__points {
        display: none;
      }
      .auth__main {
        padding: 28px 16px;
      }
      .auth__card {
        padding: 28px 22px 24px;
      }
    }
  `,
})
export class AuthShellComponent {
  readonly tag = input('Admin');
  readonly heading = input('Espace d’administration');
  readonly text = input(
    'Accès réservé au personnel de KinPay Cash. Chaque connexion et chaque action sont enregistrées dans le journal d’audit.',
  );
  readonly points = input<AuthShellPoint[]>(ADMIN_POINTS);
  readonly badge = input<IconName>('lock');
}
