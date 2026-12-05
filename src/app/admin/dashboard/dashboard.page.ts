import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  ACCOUNT_TYPE_LABELS,
  NFC_TRANSACTION_STATUS_LABELS,
  formatDate,
  formatLongDate,
  formatMoney,
  formatNumber,
  formatPhone,
  formatRelative,
  formatTime,
} from '../../domain';
import type {
  AccountType,
  AuditLogDto,
  DashboardDto,
  DashboardKycItemDto,
  NfcTransactionDto,
} from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { IconComponent } from '../../shared/ui/icon.component';
import type { IconName } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { ACCOUNT_TYPE_SLUGS } from '../accounts/account-display';
import { CreateAccountDialog } from '../accounts/create-account.dialog';
import type { CreateAccountData } from '../accounts/create-account.dialog';
import { NFC_TRANSACTION_VARIANTS } from '../nfc/nfc-display';
import { RegisterChipDialog } from '../nfc/register-chip.dialog';
import type { RegisterChipData } from '../nfc/register-chip.dialog';
import { AccountsTrendChartComponent } from './accounts-trend-chart.component';
import type { TrendPoint } from './accounts-trend-chart.component';
import { DashboardHeroesComponent } from './dashboard-heroes.component';

/** Au-delà, l'ancienneté d'un dossier KYC passe en rouge (comme l'écran KYC). */
const LATE_HOURS = 48;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Rafraîchissement de l'horloge de l'en-tête. */
const CLOCK_MS = 30_000;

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

/** Raccourci : ouvre une fenêtre (création) ou mène à un écran. */
interface QuickAction {
  key: string;
  label: string;
  hint: string;
  icon: IconName;
  tone: 'blue' | 'violet' | 'teal' | 'orange' | 'slate';
  link?: string;
  query?: Record<string, string>;
  run?: () => void;
}

/** Ligne du résumé des comptes. */
interface SummaryRow {
  key: string;
  label: string;
  value: number;
  note: string;
  icon: IconName;
  tone: QuickAction['tone'];
  link: string;
  query?: Record<string, string>;
}

/**
 * /admin — tableau de bord (SPECS écran 2, D38), d'après la maquette « Tableau de bord » :
 * cartes vedettes (composant à part), actions rapides, évolution des comptes, répartition des clients, derniers
 * paiements NFC, résumé, file KYC et dernières actions. Chaque bloc n'apparaît que si
 * l'administrateur peut voir l'écran correspondant (l'API le renvoie à null).
 */
@Component({
  selector: 'kp-dashboard-page',
  imports: [
    RouterLink,
    PageHeaderComponent,
    SpinnerComponent,
    AvatarComponent,
    BadgeComponent,
    IconComponent,
    AccountsTrendChartComponent,
    DashboardHeroesComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export class DashboardPage {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly store = inject(AuthStore);
  private readonly dialog = inject(Dialog);
  private readonly snackbar = inject(SnackbarService);

  readonly typeLabels = ACCOUNT_TYPE_LABELS;
  readonly typeSlugs = ACCOUNT_TYPE_SLUGS;
  readonly paymentLabels = NFC_TRANSACTION_STATUS_LABELS;
  readonly paymentVariants = NFC_TRANSACTION_VARIANTS;
  readonly formatNumber = formatNumber;
  readonly formatPhone = formatPhone;

  readonly data = signal<DashboardDto | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  /** Période de la courbe des comptes, en jours. */
  readonly range = signal<7 | 30>(30);
  readonly now = signal(new Date());

  readonly subtitle = computed(() => {
    const first = this.store.me()?.firstName;
    return `${first ? `Bonjour ${first}, b` : 'B'}ienvenue sur KinPay Cash Admin.`;
  });
  readonly today = computed(() => formatLongDate(this.now()));
  readonly clock = computed(() => `${formatTime(this.now())} (UTC+1)`);
  readonly bellLabel = computed(() => {
    const late = this.data()?.kyc?.late ?? 0;
    return late
      ? `${late} dossier${late > 1 ? 's' : ''} KYC en retard (plus de 48 h)`
      : 'Aucun dossier KYC en retard';
  });

  readonly empty = computed(() => {
    const d = this.data();
    return !!d && !d.accounts && !d.kyc && !d.nfc && !d.recentActivity;
  });

  /** Courbe : total des comptes à la fin de chaque jour, reconstitué depuis les inscriptions. */
  readonly trend = computed<TrendPoint[]>(() => {
    const a = this.data()?.accounts;
    if (!a) return [];
    let total = a.clients.total + a.agents.total + a.merchants.total;
    const points: TrendPoint[] = [];
    for (let i = a.signups.length - 1; i >= 0; i--) {
      const day = a.signups[i]!;
      const added = day.clients + day.agents + day.merchants;
      points.unshift({ date: day.date, total: Math.max(0, total), added });
      total -= added;
    }
    return points.slice(-this.range());
  });
  readonly trendAdded = computed(() => this.trend().reduce((n, p) => n + p.added, 0));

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

  /** Seulement les actions que le rôle permet (les autres ne sont pas affichées). */
  readonly actions = computed<QuickAction[]>(() => {
    const can = (screen: Parameters<AuthStore['can']>[0], action?: 'EDIT') =>
      this.store.can(screen, action);
    const list: (QuickAction | false)[] = [
      can('ACCOUNTS', 'EDIT') && {
        key: 'client',
        label: 'Ajouter un client',
        hint: 'Nouveau compte client',
        icon: 'user-plus',
        tone: 'blue',
        run: () => void this.createAccount('CLIENT'),
      },
      can('ACCOUNTS', 'EDIT') && {
        key: 'merchant',
        label: 'Créer un marchand',
        hint: 'Nouveau compte marchand',
        icon: 'store',
        tone: 'teal',
        run: () => void this.createAccount('MERCHANT'),
      },
      can('NFC', 'EDIT') && {
        key: 'chip',
        label: 'Enregistrer une puce',
        hint: 'Associer une puce NFC',
        icon: 'nfc',
        tone: 'violet',
        run: () => void this.registerChip(),
      },
      can('NFC') && {
        key: 'nfc',
        label: 'Gérer les puces NFC',
        hint: 'Puces et paiements',
        icon: 'nfc',
        tone: 'slate',
        link: '/admin/nfc',
      },
      can('KYC') && {
        key: 'kyc',
        label: 'Valider les dossiers',
        hint: 'File de validation KYC',
        icon: 'id-card',
        tone: 'orange',
        link: '/admin/kyc',
      },
      can('CURRENCIES') && {
        key: 'currencies',
        label: 'Devises et taux',
        hint: 'Taux de change et frais',
        icon: 'currency',
        tone: 'teal',
        link: '/admin/parametres',
      },
      can('AUDIT') && {
        key: 'audit',
        label: "Journal d'audit",
        hint: 'Toutes les actions',
        icon: 'list',
        tone: 'slate',
        link: '/admin/audit',
      },
    ];
    return list.filter((a): a is QuickAction => !!a);
  });

  readonly summary = computed<SummaryRow[]>(() => {
    const d = this.data();
    if (!d) return [];
    const rows: SummaryRow[] = [];
    if (d.accounts) {
      const a = d.accounts;
      rows.push(
        {
          key: 'clients',
          label: 'Clients',
          value: a.clients.total,
          note: `+${formatNumber(a.clients.newThisWeek)} sur 7 jours`,
          icon: 'users',
          tone: 'blue',
          link: '/admin/comptes',
          query: { type: ACCOUNT_TYPE_SLUGS.CLIENT },
        },
        {
          key: 'agents',
          label: 'Agents',
          value: a.agents.total,
          note: this.plural(a.agents.active, 'actif', 'actifs'),
          icon: 'user-cog',
          tone: 'orange',
          link: '/admin/comptes',
          query: { type: ACCOUNT_TYPE_SLUGS.AGENT },
        },
        {
          key: 'merchants',
          label: 'Marchands',
          value: a.merchants.total,
          note: `${formatNumber(a.merchants.activating)} en activation`,
          icon: 'store',
          tone: 'teal',
          link: '/admin/comptes',
          query: { type: ACCOUNT_TYPE_SLUGS.MERCHANT },
        },
      );
    }
    if (d.nfc) {
      rows.push(
        {
          key: 'chips',
          label: 'Puces NFC actives',
          value: d.nfc.activeChips,
          note: `+${formatNumber(d.nfc.newChipsThisWeek)} sur 7 jours`,
          icon: 'nfc',
          tone: 'violet',
          link: '/admin/nfc',
        },
        {
          key: 'payments',
          label: 'Paiements NFC (7 j)',
          value: d.nfc.payments.count,
          note: 'paiements réussis',
          icon: 'coins',
          tone: 'blue',
          link: '/admin/nfc',
          query: { vue: 'transactions' },
        },
      );
    }
    if (d.kyc) {
      rows.push({
        key: 'kyc',
        label: 'Dossiers KYC en attente',
        value: d.kyc.pending,
        note: `${formatNumber(d.kyc.late)} en retard`,
        icon: 'id-card',
        tone: 'orange',
        link: '/admin/kyc',
      });
    }
    return rows;
  });

  constructor() {
    void this.load();
    const timer = setInterval(() => this.now.set(new Date()), CLOCK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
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

  async createAccount(type: AccountType): Promise<void> {
    const ref = this.dialog.open<string, CreateAccountData>(CreateAccountDialog, {
      data: { type },
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'create-account-title',
    });
    const id = await firstValueFrom(ref.closed);
    if (id) {
      this.snackbar.success('Compte créé.');
      await this.router.navigate(['/admin/comptes', id]);
    }
  }

  async registerChip(): Promise<void> {
    const ref = this.dialog.open<string, RegisterChipData>(RegisterChipDialog, {
      data: {},
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'register-chip-title',
    });
    const result = await firstValueFrom(ref.closed);
    if (result) {
      this.snackbar.success(result);
      await this.load();
    }
  }

  plural(count: number, one: string, many: string): string {
    return `${formatNumber(count)} ${count > 1 ? many : one}`;
  }

  amount(p: NfcTransactionDto): string {
    return formatMoney(p.amount, p.currency, undefined, 2);
  }

  age(item: DashboardKycItemDto): string {
    return formatRelative(item.submittedAt);
  }

  isLate(item: DashboardKycItemDto): boolean {
    return Date.now() - new Date(item.submittedAt).getTime() > LATE_HOURS * 3_600_000;
  }

  /** Heure pour aujourd'hui, « Hier », sinon la date (heure de Kinshasa). */
  when(at: AuditLogDto | NfcTransactionDto, now = new Date()): string {
    const day = formatDate(at.createdAt);
    if (day === formatDate(now)) return formatTime(at.createdAt);
    if (day === formatDate(new Date(now.getTime() - DAY_MS))) return 'Hier';
    return day;
  }
}
