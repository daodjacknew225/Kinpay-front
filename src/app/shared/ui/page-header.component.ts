import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from './icon.component';
import { ProfileMenuComponent } from './profile-menu.component';
import type { IconName } from './icon.component';

/**
 * En-tête des pages admin : pastille d'icône (optionnelle), fil d'Ariane (optionnel), titre,
 * sous-titre, actions à droite. Contenu projeté : [breadcrumb], [titleExtras] (badges à côté du titre),
 * et les actions (par défaut).
 */
@Component({
  selector: 'kp-page-header',
  imports: [IconComponent, ProfileMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="page-header">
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
        <!-- Administrateur connecté, en haut à droite de chaque écran (D39) -->
        <kp-profile-menu />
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
      padding: 22px 32px;
      background:
        radial-gradient(80% 140% at 0% 0%, var(--primary-soft) 0%, transparent 70%), var(--surface);
      border-bottom: 1px solid var(--border);
      box-shadow: 0 1px 2px rgba(11, 31, 68, 0.03);
    }
    .page-header__lead {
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
    }
    .page-header__actions:empty {
      display: none;
    }
    @media (max-width: 640px) {
      .page-header {
        padding: 16px;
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
