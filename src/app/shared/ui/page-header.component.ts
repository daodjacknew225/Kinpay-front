import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * En-tête blanc des pages admin : fil d'Ariane (optionnel), titre, sous-titre, actions à droite.
 * Contenu projeté : [breadcrumb], [titleExtras] (badges à côté du titre), et les actions (par défaut).
 */
@Component({
  selector: 'kp-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-header">
      <div class="page-header__titles">
        <ng-content select="[breadcrumb]" />
        <div class="page-header__title-row">
          <h1 class="page-header__title">{{ title() }}</h1>
          <ng-content select="[titleExtras]" />
        </div>
        @if (subtitle()) {
          <span class="page-header__subtitle">{{ subtitle() }}</span>
        }
      </div>
      <div class="page-header__actions">
        <ng-content />
      </div>
    </header>
  `,
  styles: `
    .page-header {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      align-items: center;
      justify-content: space-between;
      padding: 20px 32px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .page-header__titles {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .page-header__titles:has(> [breadcrumb]) {
      gap: 6px;
    }
    .page-header__title-row {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .page-header__title {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
    }
    .page-header__subtitle {
      font-size: 13px;
      color: var(--text-muted);
    }
    .page-header__actions {
      display: flex;
      gap: 12px;
      align-items: center;
      flex-wrap: wrap;
    }
    .page-header__actions:empty {
      display: none;
    }
    @media (max-width: 640px) {
      .page-header {
        padding: 16px;
      }
    }
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
}
