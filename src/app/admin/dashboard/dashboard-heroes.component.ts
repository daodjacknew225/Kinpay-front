import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatMoney, formatNumber } from '../../domain';
import type { DashboardDto } from '../../domain';
import { IconComponent } from '../../shared/ui/icon.component';
import { ACCOUNT_TYPE_SLUGS } from '../accounts/account-display';

/**
 * Cartes vedettes du tableau de bord (D38, maquette) : clients, validation KYC, paiements NFC et
 * puces NFC, en dégradé. Une carte n'apparaît que si son bloc est renvoyé (permission de l'écran).
 */
@Component({
  selector: 'kp-dashboard-heroes',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard-heroes.component.html',
  styleUrl: './dashboard-heroes.component.scss',
})
export class DashboardHeroesComponent {
  readonly data = input.required<DashboardDto>();

  readonly typeSlugs = ACCOUNT_TYPE_SLUGS;
  readonly formatNumber = formatNumber;

  /** Paiements NFC : évolution sur 7 jours par rapport aux 7 jours d'avant. */
  readonly paymentsDelta = computed(() => {
    const p = this.data().nfc?.payments;
    if (!p || (!p.count && !p.previousCount)) return null;
    if (!p.previousCount) return { up: true, text: 'Nouveau' };
    const change = Math.round(((p.count - p.previousCount) / p.previousCount) * 100);
    return {
      up: change >= 0,
      text: `${change >= 0 ? '+' : '−'}${formatNumber(Math.abs(change))} %`,
    };
  });
  readonly paymentVolumes = computed(() =>
    (this.data().nfc?.payments.volumes ?? []).map((v) =>
      formatMoney(v.total, v.currency, undefined, 2),
    ),
  );
}
