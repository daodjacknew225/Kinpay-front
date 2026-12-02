import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../../shared/ui/icon.component';
import type { IconName } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';

/**
 * Écran admin dont le contenu arrive plus tard : sprints suivants (tableau de bord, comptes, KYC)
 * ou « Bientôt disponible » (Support, Contenu du site). Titre, texte et icône viennent des données de route.
 */
@Component({
  selector: 'kp-pending-page',
  imports: [PageHeaderComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header [title]="title()" [subtitle]="subtitle()" [icon]="icon()" />
    <div class="page-body">
      <section class="empty-state" aria-labelledby="pending-title">
        <div class="empty-state__icon">
          <kp-icon name="clock" [size]="30" />
        </div>
        <span class="empty-state__tag">Prochaine version</span>
        <h2 class="empty-state__title" id="pending-title">Bientôt disponible</h2>
        <p class="empty-state__text">{{ text() }}</p>
      </section>
    </div>
  `,
})
export class PendingPage {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly icon = input<IconName | null>(null);
  readonly text = input<string>(
    'Cet écran sera disponible dans une prochaine version de la console.',
  );
}
