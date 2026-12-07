import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AuthShellComponent } from '../../admin/auth/auth-shell.component';
import type { AuthShellPoint } from '../../admin/auth/auth-shell.component';
import type { IconName } from '../../shared/ui/icon.component';

const SPACE_POINTS: AuthShellPoint[] = [
  { icon: 'lock', text: 'Connexion avec votre numéro de téléphone et votre code PIN' },
  {
    icon: 'shield-check',
    text: 'Code d’activation remis en main propre, après contrôle de votre pièce d’identité',
  },
  { icon: 'clock', text: 'Connexion bloquée 30 minutes après 5 essais incorrects' },
];

/** Gabarit des écrans d'accès des espaces client, agent et marchand (D43). */
@Component({
  selector: 'kp-space-auth-shell',
  imports: [AuthShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-auth-shell
      tag="Espace"
      heading="Votre portefeuille KinPay Cash"
      text="Clients, agents et marchands : consultez vos soldes et l’historique de vos opérations, en toute sécurité."
      [points]="points"
      [badge]="badge()"
    >
      <ng-content />
    </kp-auth-shell>
  `,
})
export class SpaceAuthShellComponent {
  readonly badge = input<IconName>('lock');
  readonly points = SPACE_POINTS;
}
