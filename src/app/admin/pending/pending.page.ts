import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';

/**
 * Écran admin dont le contenu arrive plus tard : sprints suivants (tableau de bord, comptes, KYC, paramètres)
 * ou « Bientôt disponible » (Support, Contenu du site). Titre et texte viennent des données de route.
 */
@Component({
  selector: 'kp-pending-page',
  imports: [PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header [title]="title()" [subtitle]="subtitle()" />
    <div class="page-body">
      <section class="placeholder-block">
        <h2>Bientôt disponible</h2>
        <p>{{ text() }}</p>
      </section>
    </div>
  `,
})
export class PendingPage {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly text = input<string>(
    'Cet écran sera disponible dans une prochaine version de la console.',
  );
}
