import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AUDIT_TYPES, AUDIT_TYPE_LABELS, KINSHASA_TIME_ZONE, formatDateTime } from '../../domain';
import type { AuditListResponse, AuditType } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import type { AuditFilters } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { saveBlob } from '../../core/util/download';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';

type Period = '7d' | 'today' | '30d';
const PAGE_SIZE = 20;

/** Début de la journée en cours à Kinshasa (UTC+1, sans heure d'été), au format ISO. */
function startOfTodayKinshasa(now = new Date()): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: KINSHASA_TIME_ZONE }).format(now); // AAAA-MM-JJ
  return new Date(`${day}T00:00:00+01:00`).toISOString();
}

/** /admin/audit — maquette Audit.dc.html. Lecture seule : le journal ne peut être ni modifié ni supprimé. */
@Component({
  selector: 'kp-audit-page',
  imports: [FormsModule, PageHeaderComponent, SpinnerComponent, AvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audit.page.html',
  styleUrl: './audit.page.scss',
})
export class AuditPage {
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly types = AUDIT_TYPES;
  readonly typeLabels = AUDIT_TYPE_LABELS;
  readonly formatDateTime = formatDateTime;

  readonly adminId = signal('');
  readonly type = signal<AuditType | ''>('');
  readonly period = signal<Period>('7d');
  readonly page = signal(1);

  readonly data = signal<AuditListResponse | null>(null);
  readonly loading = signal(true);
  readonly exporting = signal(false);

  readonly rangeLabel = computed(() => {
    const d = this.data();
    if (!d || d.total === 0) return 'Aucune action pour ces filtres';
    const first = (d.page - 1) * d.pageSize + 1;
    const last = first + d.items.length - 1;
    return `${first} à ${last} sur ${d.total} action${d.total > 1 ? 's' : ''}`;
  });
  readonly hasPrevious = computed(() => this.page() > 1);
  readonly hasNext = computed(() => {
    const d = this.data();
    return !!d && d.page * d.pageSize < d.total;
  });

  constructor() {
    void this.load();
  }

  private filters(): AuditFilters {
    const now = new Date();
    const from =
      this.period() === 'today'
        ? startOfTodayKinshasa(now)
        : new Date(now.getTime() - (this.period() === '7d' ? 7 : 30) * 86_400_000).toISOString();
    return {
      adminId: this.adminId() || undefined,
      type: this.type() || undefined,
      from,
      page: this.page(),
      pageSize: PAGE_SIZE,
    };
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.data.set(await this.api.audit(this.filters()));
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.loading.set(false);
    }
  }

  applyFilters(): void {
    this.page.set(1);
    void this.load();
  }

  goTo(delta: number): void {
    this.page.update((p) => Math.max(1, p + delta));
    void this.load();
  }

  async exportCsv(): Promise<void> {
    this.exporting.set(true);
    try {
      const { page: _p, pageSize: _s, ...filters } = this.filters();
      const blob = await this.api.auditCsv(filters);
      saveBlob(blob, `journal-audit-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.exporting.set(false);
    }
  }
}
