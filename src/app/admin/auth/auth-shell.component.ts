import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Gabarit des écrans d'accès (Login.dc.html) : panneau bleu nuit à gauche, carte de formulaire à droite.
 * Utilisé par la connexion, le mot de passe oublié, la réinitialisation et le changement forcé.
 */
@Component({
  selector: 'kp-auth-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth">
      <aside class="auth__aside">
        <div class="auth__brand">
          <div class="auth__logo" aria-hidden="true">K</div>
          <span class="auth__name">KinPay Cash</span>
        </div>
        <div class="auth__pitch">
          <h1 class="auth__title">Espace d'administration</h1>
          <p class="auth__text">
            Accès réservé au personnel de KinPay Cash. Chaque connexion et chaque action sont
            enregistrées dans le journal d'audit.
          </p>
        </div>
        <span class="auth__copy">© 2026 KinPay Cash · Kinshasa, RDC</span>
      </aside>
      <main class="auth__main">
        <section class="auth__card">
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
      flex: 1 1 360px;
      background: var(--navy);
      color: #ffffff;
      padding: 48px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 40px;
    }
    .auth__brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .auth__logo {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: var(--primary);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 20px;
    }
    .auth__name {
      font-weight: 700;
      font-size: 22px;
    }
    .auth__pitch {
      display: flex;
      flex-direction: column;
      gap: 16px;
      max-width: 420px;
    }
    .auth__title {
      font-size: 34px;
      line-height: 1.2;
      font-weight: 700;
    }
    .auth__text {
      font-size: 16px;
      line-height: 1.6;
      color: var(--navy-text);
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
    }
    .auth__card {
      flex: 0 1 400px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 32px;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    @media (max-width: 640px) {
      .auth__aside {
        padding: 32px 24px;
        gap: 24px;
      }
      .auth__title {
        font-size: 28px;
      }
      .auth__main {
        padding: 32px 16px;
      }
      .auth__card {
        padding: 24px;
      }
    }
  `,
})
export class AuthShellComponent {}
