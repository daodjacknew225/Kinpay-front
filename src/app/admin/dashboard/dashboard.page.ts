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
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { ACCOUNT_TYPE_SLUGS } from '../accounts/account-display';

/** Au-delà, l'ancienneté d'un dossier KYC passe en rouge (comme l'écran KYC). */
const LATE_HOURS = 48;
const DAY_MS = 24 * 60 * 60 * 1000;

type StatusKey = keyof NonNullable<DashboardDto['accounts']>['clientsByStatus'];

/** Barres « Clients par statut », dans l'ordre de la maquette. */
const STATUS_BARS: { key: StatusKey; label: string; tone: string }[] = [
  { key: 'verified', label: 'KYC validé', tone: 'primary' },
  { key: 'pending', label: 'KYC en attente', tone: 'warning' },
  { key: 'none', label: 'Sans KYC (niveau 0)', tone: 'neutral' },
  { key: 'blocked', label: 'Bloqués', tone: 'danger' },
];

/**
 * /admin — tableau de bord (SPECS écran 2, maquette Main.dc.html, D38). Chaque bloc n'apparaît que
 * si l'administrateur peut voir l'écran correspondant (l'API le renvoie alors à null).
 */
@Component({
  selector: 'kp-dashboard-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, SpinnerComponent, AvatarComponent],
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
    const day = formatLongDate(d?.generatedAt ?? new Date());
    return d ? `${day} · mis à jour à ${formatTime(d.generatedAt)}` : day;
  });
  readonly empty = computed(() => {
    const d = this.data();
    return !!d && !d.accounts && !d.kyc && !d.recentActivity;
  });
  readonly statusBars = computed(() => {
    const a = this.data()?.accounts;
    if (!a) return [];
    const total = a.clients.total;
    return STATUS_BARS.map((b) => {
      const count = a.clientsByStatus[b.key];
      // Une barre non vide reste visible, même très petite
      const percent = total ? Math.max((count / total) * 100, count ? 1.5 : 0) : 0;
      return { ...b, count, percent };
    });
  });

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
