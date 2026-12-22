import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  ACCOUNT_PHOTO_MAX_BYTES,
  ACCOUNT_PHOTO_TYPES,
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_TYPE_LABELS,
  formatDate,
  formatDateTime,
  formatMoney,
  formatPhone,
  formatTime,
  formatNfcUid,
  KYC_STATUS_LABELS,
  NFC_CHIP_STATUS_LABELS,
} from '../../domain';
import type {
  AccountDetailDto,
  AccountHistoryEntryDto,
  AccountKycSubmissionDto,
  AccountLimitDto,
  NfcChipDto,
} from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { downscaleImage } from '../../core/util/image';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { CurrencyLogoComponent } from '../../shared/ui/currency-logo.component';
import { openDocumentViewer } from '../../shared/ui/document-viewer.dialog';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { KYC_STATUS_VARIANTS } from '../kyc/kyc-display';
import { SubmitKycDialog } from '../kyc/submit-kyc.dialog';
import type { SubmitKycData } from '../kyc/submit-kyc.dialog';
import { ManageChipDialog } from '../nfc/manage-chip.dialog';
import type { ManageChipData } from '../nfc/manage-chip.dialog';
import { NFC_STATUS_VARIANTS } from '../nfc/nfc-display';
import { RegisterChipDialog } from '../nfc/register-chip.dialog';
import type { RegisterChipData } from '../nfc/register-chip.dialog';
import { AccountWalletsComponent } from '../transactions/account-wallets.component';
import { AccountActionDialog } from './account-action.dialog';
import { ActivationCodeDialog } from './activation-code.dialog';
import type { ActivationCodeData } from './activation-code.dialog';
import type { AccountAction, AccountActionData } from './account-action.dialog';
import {
  ACCOUNT_SCREENS,
  accountImageTexts,
  ACCOUNT_TYPE_SLUGS,
  accountStatusVariant,
  kycBadge,
} from './account-display';

type LimitKey = 'perTransaction' | 'perDay' | 'maxBalance';
const MAX_NOTE = 2000;
/** Actions du journal faites par le titulaire lui-même (sans administrateur) : inscription, espace web (D43). */
const TITULAR_ACTIONS = new Set<string>([
  'ACCOUNT_CREATED',
  'ACCOUNT_SIGNED_UP',
  'ACCOUNT_ACTIVATED',
  'ACCOUNT_PIN_CHANGED',
  'KYC_SELF_SUBMITTED',
  'KYC_SELF_RESUBMITTED',
]);

/**
 * /admin/comptes/:id — fiche d'un compte (maquette FicheCompte.dc.html, réorganisée en D33) :
 * bandeau profil (photo, nom, badges, coordonnées, actions), puis Identité et KYC à gauche,
 * Notes et Historique à droite, plafonds et portefeuilles (D41) en pleine largeur.
 */
@Component({
  selector: 'kp-account-page',
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    BadgeComponent,
    SpinnerComponent,
    AvatarComponent,
    CurrencyLogoComponent,
    AccountWalletsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './account.page.html',
  styleUrl: './account.page.scss',
})
export class AccountPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly store = inject(AuthStore);
  private readonly snackbar = inject(SnackbarService);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  readonly typeLabels = ACCOUNT_TYPE_LABELS;
  readonly screens = ACCOUNT_SCREENS;
  readonly statusLabels = ACCOUNT_STATUS_LABELS;
  readonly statusVariant = accountStatusVariant;
  readonly formatDate = formatDate;
  readonly formatDateTime = formatDateTime;
  readonly formatPhone = formatPhone;
  readonly maxNote = MAX_NOTE;
  readonly formatUid = formatNfcUid;
  readonly chipStatusLabels = NFC_CHIP_STATUS_LABELS;
  readonly chipVariants = NFC_STATUS_VARIANTS;
  readonly photoAccept = ACCOUNT_PHOTO_TYPES.join(',');
  readonly limitColumns: { key: LimitKey; label: string }[] = [
    { key: 'perTransaction', label: 'Par transaction' },
    { key: 'perDay', label: 'Par jour' },
    { key: 'maxBalance', label: 'Solde maximum' },
  ];

  readonly account = signal<AccountDetailDto | null>(null);
  readonly loading = signal(true);
  readonly notFound = signal(false);
  readonly note = signal('');
  readonly savingNote = signal(false);
  readonly savingPhoto = signal(false);
  /** Puces NFC du client (D34) ; null tant qu'elles ne sont pas chargées ou sans la permission. */
  readonly chips = signal<NfcChipDto[] | null>(null);

  readonly canEdit = computed(() => this.store.can('ACCOUNTS', 'EDIT'));
  readonly canViewNfc = computed(() => this.store.can('NFC'));
  readonly canViewKyc = computed(() => this.store.can('KYC'));
  readonly kycStatusLabels = KYC_STATUS_LABELS;
  readonly kycStatusVariants = KYC_STATUS_VARIANTS;
  /** Dépôt d'un dossier (D36) : « Validation KYC : modifier », niveau 2 pas encore atteint, aucun dossier en attente. */
  readonly canSubmitKyc = computed(() => {
    const a = this.account();
    return (
      !!a && this.store.can('KYC', 'EDIT') && a.kycLevel < 2 && a.openKyc?.status !== 'PENDING'
    );
  });
  readonly canEditNfc = computed(() => this.store.can('NFC', 'EDIT'));
  /** Bloc « Portefeuilles » (D41). */
  readonly canViewTransactions = computed(() => this.store.can('TRANSACTIONS'));
  readonly typeSlug = computed(() => {
    const a = this.account();
    return a ? ACCOUNT_TYPE_SLUGS[a.type] : 'clients';
  });
  readonly kyc = computed(() => {
    const a = this.account();
    if (!a) return null;
    const badge = kycBadge(a);
    return {
      variant: badge.variant,
      label: a.kycPending
        ? `KYC niveau ${a.kycLevel} · dossier en attente`
        : `KYC niveau ${a.kycLevel}`,
    };
  });
  readonly address = computed(() => {
    const a = this.account();
    return a ? [a.address, a.commune, a.city].filter(Boolean).join(', ') : '';
  });
  /** Photo du titulaire, ou logo d'un marchand (D40). */
  readonly image = computed(() => accountImageTexts(this.account()?.type ?? 'CLIENT'));
  readonly photoCaption = computed(() => {
    const photo = this.account()?.photo;
    if (!photo) return this.image().none;
    return photo.source === 'KYC' ? 'Selfie du dossier KYC' : this.image().uploaded;
  });
  /** Historique : la création depuis l'application mobile n'est pas au journal, on l'ajoute. */
  readonly history = computed<AccountHistoryEntryDto[]>(() => {
    const a = this.account();
    if (!a) return [];
    if (a.history.some((h) => h.action === 'ACCOUNT_CREATED')) return a.history;
    return [
      ...a.history,
      {
        id: 'created',
        createdAt: a.createdAt,
        action: 'ACCOUNT_CREATED',
        actionLabel: 'Compte créé',
        detail: null,
        author: a.createdBy,
      },
    ];
  });
  readonly noteLength = computed(() => this.note().trim().length);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      const account = await this.api.account(this.id);
      this.account.set(account);
      if (account.type === 'CLIENT' && this.canViewNfc()) void this.loadChips();
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 404) this.notFound.set(true);
      else this.snackbar.error(e.message);
    } finally {
      this.loading.set(false);
    }
  }

  private async loadChips(): Promise<void> {
    try {
      this.chips.set((await this.api.nfcChips({ accountId: this.id, pageSize: 100 })).items);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    }
  }

  /** « niveau 1 demandé » → « Niveau 1 demandé » */
  kycRequest(s: AccountKycSubmissionDto): string {
    return s.requestLabel.charAt(0).toLocaleUpperCase('fr') + s.requestLabel.slice(1);
  }

  /** Décision d'un dossier : « Refusé le 20/11/2026 par Awa Kanku · motif : photo illisible ». */
  kycOutcome(s: AccountKycSubmissionDto): string {
    if (!s.reviewedAt) return 'En attente de décision';
    const by = s.reviewedBy ? ` par ${s.reviewedBy}` : '';
    const reason = s.reasonLabel ? ` · motif : ${s.reasonLabel.toLocaleLowerCase('fr')}` : '';
    return `${KYC_STATUS_LABELS[s.status]} le ${formatDate(s.reviewedAt)}${by}${reason}`;
  }

  /** Pièces du dossier validé dans la visionneuse (D37). */
  openKycDocuments(index: number): void {
    const a = this.account();
    const docs = a?.kyc?.documents;
    if (!a || !docs) return;
    openDocumentViewer(this.dialog, {
      owner: a.displayName,
      documents: docs,
      index,
      reload: async () => (await this.api.account(this.id)).kyc?.documents ?? [],
    });
  }

  async submitKyc(): Promise<void> {
    const a = this.account();
    if (!a) return;
    const ref = this.dialog.open<string, SubmitKycData>(SubmitKycDialog, {
      data: {
        account: { id: a.id, displayName: a.displayName, type: a.type, kycLevel: a.kycLevel },
        complement: a.openKyc?.status === 'INFO_REQUESTED',
      },
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'submit-kyc-title',
    });
    const result = await firstValueFrom(ref.closed);
    if (!result) return;
    this.snackbar.success(result);
    await this.load();
  }

  async registerChip(): Promise<void> {
    const a = this.account();
    if (!a) return;
    const ref = this.dialog.open<string, RegisterChipData>(RegisterChipDialog, {
      data: { account: { id: a.id, displayName: a.displayName, phone: a.phone } },
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'register-chip-title',
    });
    await this.afterChipDialog(await firstValueFrom(ref.closed));
  }

  async manageChip(chip: NfcChipDto): Promise<void> {
    const ref = this.dialog.open<string, ManageChipData>(ManageChipDialog, {
      data: { chipId: chip.id, canEdit: this.canEditNfc(), canViewAccounts: true },
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'manage-chip-title',
    });
    await this.afterChipDialog(await firstValueFrom(ref.closed));
  }

  /** Après une action sur une puce : message, puis puces et historique rechargés. */
  private async afterChipDialog(result: string | undefined): Promise<void> {
    if (!result) return;
    this.snackbar.success(result);
    await this.load();
  }

  lastLogin(a: AccountDetailDto): string {
    if (!a.lastLoginAt) return 'Jamais';
    const today = formatDate(new Date());
    return formatDate(a.lastLoginAt) === today
      ? `Aujourd'hui, ${formatTime(a.lastLoginAt)}`
      : formatDateTime(a.lastLoginAt);
  }

  limit(l: AccountLimitDto, key: LimitKey): string {
    const v = l[key];
    return v === null ? 'À définir' : formatMoney(v, l.currency, l.symbol, l.decimals);
  }

  historyMeta(h: AccountHistoryEntryDto): string {
    const author = h.author ?? (TITULAR_ACTIONS.has(h.action) ? 'Le titulaire' : 'Système');
    return `${author} · ${formatDateTime(h.createdAt)}`;
  }

  /** Espace web (D43) : activé le …, ou à activer ; code remis en cours ; connexion bloquée. */
  spaceStatus(a: AccountDetailDto): string {
    const parts = [
      a.activated
        ? a.activatedAt
          ? `Activé le ${formatDate(a.activatedAt)}`
          : 'Activé'
        : 'À activer',
    ];
    if (a.activationCodeExpiresAt) {
      parts.push(`code remis, valable jusqu’au ${formatDate(a.activationCodeExpiresAt)}`);
    }
    if (a.pinLockedUntil) parts.push(`connexion bloquée jusqu’à ${formatTime(a.pinLockedUntil)}`);
    return parts.join(' · ');
  }

  /** Code d'activation à remettre en main propre (D43). */
  async activationCode(): Promise<void> {
    const a = this.account();
    if (!a) return;
    const ref = this.dialog.open<boolean, ActivationCodeData>(ActivationCodeDialog, {
      data: { accountId: a.id, accountName: a.displayName, phone: a.phone, activated: a.activated },
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'activation-code-title',
    });
    await firstValueFrom(ref.closed);
    await this.load();
  }

  async act(action: AccountAction): Promise<void> {
    const a = this.account();
    if (!a) return;
    const ref = this.dialog.open<string, AccountActionData>(AccountActionDialog, {
      data: { action, accountId: a.id, accountName: a.displayName },
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'account-action-title',
    });
    const done = await firstValueFrom(ref.closed);
    if (done) {
      this.snackbar.success(done);
      await this.load();
    }
  }

  /** Nouvelle photo : réduite à 512 px (JPEG ; PNG transparent pour un logo) avant l'envoi. */
  async pickPhoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!(ACCOUNT_PHOTO_TYPES as readonly string[]).includes(file.type)) {
      this.snackbar.error('Format non pris en charge : JPEG, PNG ou WebP.');
      return;
    }
    this.savingPhoto.set(true);
    try {
      const photo = await downscaleImage(file, 512, 0.85, this.image().logo);
      if (photo.size > ACCOUNT_PHOTO_MAX_BYTES) {
        this.snackbar.error(this.image().tooBig);
        return;
      }
      await this.api.uploadAccountPhoto(this.id, photo);
      this.snackbar.success(this.image().saved);
      await this.load();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.savingPhoto.set(false);
    }
  }

  async removePhoto(): Promise<void> {
    this.savingPhoto.set(true);
    try {
      await this.api.removeAccountPhoto(this.id);
      this.snackbar.success(this.image().removed);
      await this.load();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.savingPhoto.set(false);
    }
  }

  async addNote(): Promise<void> {
    const body = this.note().trim();
    if (!body) {
      this.snackbar.error('La note est vide.');
      document.getElementById('note')?.focus();
      return;
    }
    this.savingNote.set(true);
    try {
      await this.api.addAccountNote(this.id, body);
      this.note.set('');
      this.snackbar.success('Note ajoutée.');
      await this.load();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.savingNote.set(false);
    }
  }
}
