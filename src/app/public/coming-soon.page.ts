import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** /agent et /client — espaces prévus pour les phases suivantes. */
@Component({
  selector: 'kp-coming-soon-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="soon">
      <div class="soon__card">
        <a routerLink="/" class="soon__brand">
          <span class="soon__logo" aria-hidden="true">K</span>
          <span class="soon__name">KinPay Cash</span>
        </a>
        <span class="soon__tag">{{ space() }}</span>
        <h1 class="soon__title">Bientôt disponible</h1>
        <p class="soon__text">{{ text() }}</p>
        <a routerLink="/" class="btn btn--primary">Retour à l'accueil</a>
      </div>
    </main>
  `,
  styles: `
    .soon {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 32px 16px;
      background: var(--bg);
    }
    .soon__card {
      max-width: 460px;
      width: 100%;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 32px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 16px;
    }
    .soon__brand {
      display: flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--text);
    }
    .soon__logo {
      width: 36px;
      height: 36px;
      border-radius: 9px;
      background: var(--primary);
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 18px;
    }
    .soon__name {
      font-weight: 800;
      font-size: 20px;
    }
    .soon__tag {
      background: var(--primary-soft);
      color: var(--primary-hover);
      border-radius: var(--radius-pill);
      padding: 6px 14px;
      font-size: 13px;
      font-weight: 600;
    }
    .soon__title {
      font-size: 28px;
      font-weight: 800;
    }
    .soon__text {
      font-size: 16px;
      line-height: 1.6;
      color: var(--text-body);
    }
  `,
})
export class ComingSoonPage {
  readonly space = input.required<string>();
  readonly text = input.required<string>();
}
