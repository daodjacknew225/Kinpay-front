import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from './icon.component';
import type { IconName } from './icon.component';

/**
 * Titre de section des pages admin, dans la page sous l'en-tête unique de la console (D39) :
 * pastille d'icône (optionnelle), fil d'Ariane (optionnel), titre, sous-titre, actions à droite.
 * Contenu projeté : [breadcrumb], [titleExtras] (badges à côté du titre), et les actions (par
 * défaut). Si la place manque, les actions passent sous le titre.
 */
@Component({
  selector: 'kp-page-header',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-header">
      <div class="page-header__main">
        <div class="page-header__lead">
          @if (icon(); as name) {
            <div class="page-header__icon">
              <kp-icon [name]="name" [size]="22" />
            </div>
          }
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
        </div>
        <div class="page-header__actions">
          <ng-content />
        </div>
      </div>
    </header>
  `,
  styles: `
    // Titre de section sur le fond de la page (pas de bandeau : l'en-tête est au-dessus)
    .page-header {
      padding: 26px 32px 0;
    }
    .page-header__main {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px 16px;
      min-width: 0;
    }
    .page-header__lead {
      flex: 1 1 380px;
      display: flex;
      align-items: center;
      gap: 14px;
      min-width: 0;
    }
    .page-header__icon {
      flex-shrink: 0;
      width: 46px;
      height: 46px;
      border-radius: 13px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      background: linear-gradient(135deg, #3b7bf0 0%, var(--primary) 55%, #1747a8 100%);
      box-shadow: 0 8px 18px rgba(29, 91, 214, 0.28);
    }
    .page-header__titles {
      display: flex;
      flex-direction: column;
      gap: 3px;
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
      letter-spacing: -0.01em;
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
      margin-left: auto;
    }
    .page-header__actions:empty {
      display: none;
    }
    @media (max-width: 640px) {
      .page-header {
        padding: 18px 16px 0;
      }
      .page-header__icon {
        width: 40px;
        height: 40px;
        border-radius: 11px;
      }
      .page-header__title {
        font-size: 20px;
      }
    }
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  /** Pastille d'icône à gauche du titre (même icône que l'entrée du menu). */
  readonly icon = input<IconName | null>(null);
}
