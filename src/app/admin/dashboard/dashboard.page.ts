import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  ACCOUNT_TYPE_LABELS,
  formatDate,
  formatLongDate,
  formatNumber,
  formatPhone,
  formatRelative,
  formatTime,
} from '../../domain';
import type { AuditLogDto, DashboardDto, DashboardKycItemDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { ACCOUNT_TYPE_SLUGS } from '../accounts/account-display';
import { SignupsChartComponent } from './signups-chart.component';

/** Au-delà, l'ancienneté d'un dossier KYC passe en rouge (comme l'écran KYC). */
const LATE_HOURS = 48;
const DAY_MS = 24 * 60 * 60 * 1000;

type StatusKey = keyof NonNullable<DashboardDto['accounts']>['clientsByStatus'];

/**
 * Clients par statut : ordre et couleurs fixes. Couleurs d'état (validé, en attente, neutre, bloqué),
 * toujours accompagnées du libellé et du nombre : la couleur ne porte jamais seule le sens.
 */
const STATUS_PARTS: { key: StatusKey; label: string; color: string }[] = [
  { key: 'verified', label: 'KYC validé', color: 'var(--success-btn)' },
  { key: 'pending', label: 'KYC en attente', color: 'var(--warning-dot)' },
  { key: 'none', label: 'Sans KYC (niveau 0)', color: 'var(--placeholder-border)' },
  { key: 'blocked', label: 'Bloqués', color: 'var(--danger-strong)' },
];

/**
 * /admin — tableau de bord (SPECS écran 2, D38). Ordre de lecture : chiffres clés, travail à faire
 * (file KYC), répartition des clients, tendance des inscriptions, dernières actions. Chaque bloc
 * n'apparaît que si l'administrateur peut voir l'écran correspondant (l'API le renvoie à null).
 */
@Component({
  selector: 'kp-dashboard-page',
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    SpinnerComponent,
    AvatarComponent,
    IconComponent,
    SignupsChartComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export class DashboardPage {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly store = inject(AuthStore);

  readonly typeLabels = ACCOUNT_TYPE_LABELS;
  readonly typeSlugs = ACCOUNT_TYPE_SLUGS;
  readonly formatNumber = formatNumber;
  readonly formatPhone = formatPhone;

  readonly data = signal<DashboardDto | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly query = signal('');

  readonly canSearch = computed(() => this.store.can('ACCOUNTS'));
  readonly subtitle = computed(() => {
    const d = this.data();
    const first = this.store.me()?.firstName;
    const day = formatLongDate(d?.generatedAt ?? new Date());
    const parts = [first ? `Bonjour ${first}` : null, day];
    if (d) parts.push(`mis à jour à ${formatTime(d.generatedAt)}`);
    return parts.filter(Boolean).join(' · ');
  });
  readonly empty = computed(() => {
    const d = this.data();
    return !!d && !d.accounts && !d.kyc && !d.recentActivity;
  });
  /** Part des agents actifs (jauge de la carte Agents). */
  readonly activeAgentsPercent = computed(() => {
    const a = this.data()?.accounts?.agents;
    return a && a.total ? (a.active / a.total) * 100 : 0;
  });
  readonly signupsTotal = computed(() =>
    (this.data()?.accounts?.signups ?? []).reduce(
      (n, d) => n + d.clients + d.agents + d.merchants,
      0,
    ),
  );
  readonly statusParts = computed(() => {
    const a = this.data()?.accounts;
    if (!a) return [];
    const total = a.clients.total;
    return STATUS_PARTS.map((p) => {
      const count = a.clientsByStatus[p.key];
      const share = total ? (count / total) * 100 : 0;
      return { ...p, count, share, percent: `${formatNumber(Math.round(share))} %` };
    });
  });

  /** Nom accessible de la barre de répartition (la liste dessous donne les mêmes chiffres). */
  readonly splitLabel = computed(
    () =>
      'Répartition des clients : ' +
      this.statusParts()
        .map((p) => `${p.label} ${formatNumber(p.count)} (${p.percent})`)
        .join(', '),
  );

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.data.set(await this.api.dashboard());
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.loading.set(false);
    }
  }

  /** « Rechercher un compte » : ouvre la liste des comptes filtrée. */
  search(): void {
    const q = this.query().trim();
    void this.router.navigate(['/admin/comptes'], { queryParams: q ? { q } : {} });
  }

  plural(count: number, one: string, many: string): string {
    return `${formatNumber(count)} ${count > 1 ? many : one}`;
  }

  age(item: DashboardKycItemDto): string {
    return formatRelative(item.submittedAt);
  }

  isLate(item: DashboardKycItemDto): boolean {
    return Date.now() - new Date(item.submittedAt).getTime() > LATE_HOURS * 3_600_000;
  }

  /** Heure pour aujourd'hui, « Hier », sinon la date (heure de Kinshasa). */
  when(log: AuditLogDto, now = new Date()): string {
    const day = formatDate(log.createdAt);
    if (day === formatDate(now)) return formatTime(log.createdAt);
    if (day === formatDate(new Date(now.getTime() - DAY_MS))) return 'Hier';
    return day;
  }
}
