import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';

/** Administrateur dont le rôle n'autorise aucun écran. */
@Component({
  selector: 'kp-no-access-page',
  imports: [PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header title="Aucun écran disponible" />
    <div class="page-body">
      <p class="alert alert--info" role="status">
        Votre rôle ne donne accès à aucun écran de la console. Contactez un Super Admin pour obtenir
        les permissions nécessaires.
      </p>
    </div>
  `,
})
export class NoAccessPage {}
