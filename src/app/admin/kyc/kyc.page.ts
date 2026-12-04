import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ACCOUNT_TYPE_LABELS,
  KYC_CHECKLIST_ITEMS,
  KYC_CHECKLIST_LABELS,
  KYC_PROFILES,
  KYC_REASONS,
  KYC_REASON_LABELS,
  KYC_STATUSES,
  KYC_STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatPhone,
} from '../../domain';
import type {
  KycChecklistItem,
  KycProfile,
  KycQueueItemDto,
  KycQueueResponse,
  KycReason,
  KycStatus,
  KycSubmissionDto,
} from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { openDocumentViewer } from '../../shared/ui/document-viewer.dialog';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { KYC_STATUS_VARIANTS } from './kyc-display';

/** Au-delà, l'ancienneté s'affiche en rouge (SPECS écran 5). */
const LATE_HOURS = 48;

const PROFILE_PLURALS: Record<KycProfile, string> = {
  CLIENT: 'Clients',
  AGENT: 'Agents',
  MERCHANT: 'Marchands',
};

type Decision = 'approve' | 'reject' | 'info';

function emptyChecklist(): Record<KycChecklistItem, boolean> {
  return Object.fromEntries(KYC_CHECKLIST_ITEMS.map((k) => [k, false])) as Record<
    KycChecklistItem,
    boolean
  >;
}

/**
 * /admin/kyc — maquette KYC.dc.html (D36) : file d'attente à gauche, dossier sélectionné à droite
 * (documents, informations déclarées, points de contrôle, motif, décision).
 */
@Component({
  selector: 'kp-kyc-page',
  imports: [FormsModule, RouterLink, PageHeaderComponent, BadgeComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kyc.page.html',
  styleUrl: './kyc.page.scss',
})
export class KycPage {
  private readonly api = inject(AdminApi);
  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly snackbar = inject(SnackbarService);
  private readonly dialog = inject(Dialog);

  readonly profiles = KYC_PROFILES;
  readonly profilePlurals = PROFILE_PLURALS;
  readonly statuses = KYC_STATUSES;
  readonly statusLabels = KYC_STATUS_LABELS;
  readonly statusVariants = KYC_STATUS_VARIANTS;
  readonly reasons = KYC_REASONS;
  readonly reasonLabels = KYC_REASON_LABELS;
  readonly checklistItems = KYC_CHECKLIST_ITEMS;
  readonly checklistLabels = KYC_CHECKLIST_LABELS;
  readonly typeLabels = ACCOUNT_TYPE_LABELS;
  readonly formatDate = formatDate;
  readonly formatDateTime = formatDateTime;
  readonly formatPhone = formatPhone;

  readonly type = signal<KycProfile | ''>('');
  private readonly route = inject(ActivatedRoute);
  readonly status = signal<KycStatus>(
    (KYC_STATUSES as readonly string[]).includes(
      this.route.snapshot.queryParamMap.get('statut') ?? '',
    )
      ? (this.route.snapshot.queryParamMap.get('statut') as KycStatus)
      : 'PENDING',
  );
  readonly queue = signal<KycQueueResponse | null>(null);
  readonly loadingQueue = signal(true);

  readonly selectedId = signal<string | null>(
    inject(ActivatedRoute).snapshot.queryParamMap.get('dossier'),
  );
  readonly submission = signal<KycSubmissionDto | null>(null);
  readonly loadingSubmission = signal(false);

  readonly checklist = signal<Record<KycChecklistItem, boolean>>(emptyChecklist());
  readonly reason = signal<KycReason | ''>('');
  readonly deciding = signal<Decision | null>(null);

  readonly canApprove = computed(() => this.store.can('KYC', 'APPROVE'));
  readonly canEdit = computed(() => this.store.can('KYC', 'EDIT'));
  readonly canViewAccounts = computed(() => this.store.can('ACCOUNTS'));
  readonly allChecked = computed(() => KYC_CHECKLIST_ITEMS.every((k) => this.checklist()[k]));
  readonly isPending = computed(() => this.submission()?.status === 'PENDING');
  readonly totalAll = computed(() => {
    const c = this.queue()?.counts;
    return c ? c.CLIENT + c.AGENT + c.MERCHANT : 0;
  });
  readonly summary = computed(() => {
    const q = this.queue();
    if (!q || this.status() !== 'PENDING') return 'Examen des dossiers d’identité';
    const n = this.totalAll();
    if (n === 0) return 'Aucun dossier en attente';
    const oldest = q.items[0];
    const age = oldest ? ` · le plus ancien depuis ${this.age(oldest.submittedAt)}` : '';
    return `${n} dossier${n > 1 ? 's' : ''} en attente${age}`;
  });

  constructor() {
    void this.loadQueue();
  }

  async loadQueue(): Promise<void> {
    this.loadingQueue.set(true);
    try {
      const q = await this.api.kycQueue({
        type: this.type() || undefined,
        status: this.status(),
        pageSize: 100,
      });
      this.queue.set(q);
      const selected = this.selectedId();
      // Premier dossier de la liste si rien n'est choisi (ou si le choix vient d'en sortir)
      const target = selected ?? q.items[0]?.id ?? null;
      if (target) await this.select(target, false);
      else this.submission.set(null);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.loadingQueue.set(false);
    }
  }

  applyFilters(): void {
    this.selectedId.set(null);
    void this.loadQueue();
  }

  async select(id: string, updateUrl = true): Promise<void> {
    this.selectedId.set(id);
    this.loadingSubmission.set(true);
    if (updateUrl) {
      void this.router.navigate([], { queryParams: { dossier: id }, replaceUrl: true });
    }
    try {
      const s = await this.api.kycSubmission(id);
      this.submission.set(s);
      this.checklist.set(s.status === 'PENDING' ? emptyChecklist() : { ...s.checklist });
      this.reason.set(s.status === 'PENDING' ? '' : (s.reason ?? ''));
    } catch (err) {
      this.submission.set(null);
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.loadingSubmission.set(false);
    }
  }

  /** Visionneuse (D37) : grand format, zoom, rotation, comparaison avec le selfie. */
  openDocuments(index: number): void {
    const s = this.submission();
    if (!s) return;
    openDocumentViewer(this.dialog, {
      owner: s.account.displayName,
      documents: s.documents,
      index,
      reload: async () => (await this.api.kycSubmission(s.id)).documents,
    });
  }

  toggleCheck(item: KycChecklistItem, value: boolean): void {
    this.checklist.update((c) => ({ ...c, [item]: value }));
  }

  /** Ancienneté courte : « 2 h », « 3 j ». */
  age(iso: string): string {
    const hours = (Date.now() - new Date(iso).getTime()) / 3_600_000;
    if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
    if (hours < LATE_HOURS) return `${Math.floor(hours)} h`;
    return `${Math.floor(hours / 24)} j`;
  }

  isLate(item: KycQueueItemDto): boolean {
    return (
      item.status === 'PENDING' &&
      Date.now() - new Date(item.submittedAt).getTime() > LATE_HOURS * 3_600_000
    );
  }

  declaredName(s: KycSubmissionDto): string {
    const a = s.account;
    const person = [a.firstName, a.lastName].filter(Boolean).join(' ');
    return a.businessName ? `${a.businessName}${person ? ` (gérant : ${person})` : ''}` : person;
  }

  place(s: KycSubmissionDto): string {
    return [s.account.commune, s.account.city].filter(Boolean).join(', ') || '—';
  }

  async decide(decision: Decision): Promise<void> {
    const s = this.submission();
    if (!s) return;
    if (decision === 'approve' && !this.allChecked()) {
      this.snackbar.error('Cochez tous les points de contrôle avant de valider.');
      return;
    }
    const reason = this.reason();
    if (decision !== 'approve' && !reason) {
      this.snackbar.error('Choisissez un motif.');
      document.getElementById('kyc-reason')?.focus();
      return;
    }
    this.deciding.set(decision);
    try {
      if (decision === 'approve') await this.api.approveKyc(s.id, this.checklist());
      else if (decision === 'reject') {
        await this.api.rejectKyc(s.id, reason as KycReason, this.checklist());
      } else await this.api.requestKycInfo(s.id, reason as KycReason, this.checklist());
      this.snackbar.success(
        decision === 'approve'
          ? `${s.account.displayName} : niveau ${s.requestedLevel} validé.`
          : decision === 'reject'
            ? `${s.account.displayName} : dossier refusé.`
            : `${s.account.displayName} : complément demandé.`,
      );
      // Dossier suivant de la file
      this.selectedId.set(null);
      await this.loadQueue();
      await this.refreshCounters();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.deciding.set(null);
    }
  }

  /** Pastille « Validation KYC » du menu. */
  private async refreshCounters(): Promise<void> {
    try {
      this.store.setMe(await this.api.me());
    } catch {
      // Sans gravité : la pastille se mettra à jour au prochain chargement.
    }
  }
}
