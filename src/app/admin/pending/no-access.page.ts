import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';

/** Administrateur dont le rôle n'autorise aucun écran. */
@Component({
  selector: 'kp-no-access-page',
  imports: [PageHeaderComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header title="Aucun écran disponible" icon="lock" />
    <div class="page-body">
      <section class="empty-state empty-state--warning" role="status">
        <div class="empty-state__icon">
          <kp-icon name="lock" [size]="30" />
        </div>
        <h2 class="empty-state__title">Accès limité</h2>
        <p class="empty-state__text">
          Votre rôle ne donne accès à aucun écran de la console. Contactez un Super Admin pour
          obtenir les permissions nécessaires.
        </p>
      </section>
    </div>
  `,
})
export class NoAccessPage {}
