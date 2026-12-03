import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  NFC_CHIP_ACTIONS,
  NFC_CHIP_STATUS_LABELS,
  formatDateTime,
  formatNfcUid,
  formatPhone,
  normalizeNfcUid,
} from '../../domain';
import type { NfcChipAction, NfcChipDetailDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import type { DialogIcon, DialogTone } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { NFC_STATUS_VARIANTS, chipActions, nfcUidError } from './nfc-display';

export interface ManageChipData {
  chipId: string;
  /** « Puces NFC : modifier ». */
  canEdit: boolean;
  /** Lien vers la fiche du client (« Comptes : voir »). */
  canViewAccounts: boolean;
}

type Task = NfcChipAction | 'UID' | 'REPLACE' | 'LABEL';

interface TaskText {
  title: string;
  intro: string;
  confirm: string;
  done: string;
  danger: boolean;
}

const TASKS: Record<Task, TaskText> = {
  SUSPEND: {
    title: 'Suspendre la puce',
    intro: 'La puce ne permet plus de payer jusqu’à sa réactivation.',
    confirm: 'Suspendre',
    done: 'Puce suspendue.',
    danger: false,
  },
  REACTIVATE: {
    title: 'Réactiver la puce',
    intro: 'La puce permet de nouveau de payer.',
    confirm: 'Réactiver',
    done: 'Puce réactivée.',
    danger: false,
  },
  BLOCK: {
    title: 'Bloquer la puce',
    intro:
      'Blocage immédiat en cas de perte ou de suspicion de fraude. La puce pourra être débloquée après vérification.',
    confirm: 'Bloquer la puce',
    done: 'Puce bloquée.',
    danger: true,
  },
  UNBLOCK: {
    title: 'Débloquer la puce',
    intro: 'À faire seulement après vérification : la puce permet de nouveau de payer.',
    confirm: 'Débloquer',
    done: 'Puce débloquée.',
    danger: false,
  },
  DEACTIVATE: {
    title: 'Désactiver définitivement',
    intro:
      'Irréversible : la puce ne pourra plus jamais être utilisée, ni attribuée à un autre client.',
    confirm: 'Désactiver définitivement',
    done: 'Puce désactivée définitivement.',
    danger: true,
  },
  UID: {
    title: 'Modifier l’identifiant',
    intro:
      'Pour corriger une erreur de saisie sur la même puce. Pour une nouvelle puce physique, utilisez « Remplacer la puce ».',
    confirm: 'Modifier l’identifiant',
    done: 'Identifiant modifié.',
    danger: false,
  },
  REPLACE: {
    title: 'Remplacer la puce',
    intro:
      'Une nouvelle puce est associée au même client ; l’ancienne est désactivée définitivement.',
    confirm: 'Remplacer la puce',
    done: 'Puce remplacée.',
    danger: true,
  },
  LABEL: {
    title: 'Modifier le libellé',
    intro: 'Le libellé aide à distinguer les puces d’un client (carte, bracelet…).',
    confirm: 'Enregistrer',
    done: 'Libellé modifié.',
    danger: false,
  },
};

/** Gérer une puce NFC (D34) : détail, historique et actions, avec motif et confirmation. */
@Component({
  selector: 'kp-manage-chip-dialog',
  imports: [FormsModule, RouterLink, DialogShellComponent, SpinnerComponent, BadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './manage-chip.dialog.html',
  styleUrl: './manage-chip.dialog.scss',
})
export class ManageChipDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<ManageChipData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly statusLabels = NFC_CHIP_STATUS_LABELS;
  readonly statusVariants = NFC_STATUS_VARIANTS;
  readonly actionLabels = Object.fromEntries(
    Object.entries(NFC_CHIP_ACTIONS).map(([k, v]) => [k, v.label]),
  ) as Record<NfcChipAction, string>;
  readonly formatUid = formatNfcUid;
  readonly formatPhone = formatPhone;
  readonly formatDateTime = formatDateTime;

  readonly chip = signal<NfcChipDetailDto | null>(null);
  readonly task = signal<Task | null>(null);
  readonly step = signal<'form' | 'review'>('form');
  readonly running = signal(false);
  readonly submitted = signal(false);

  readonly reason = signal('');
  readonly newUid = signal('');
  readonly confirmUid = signal('');
  readonly label = signal('');

  readonly text = computed(() => {
    const t = this.task();
    return t ? TASKS[t] : null;
  });
  readonly actions = computed(() => {
    const c = this.chip();
    return c && this.data.canEdit ? chipActions(c.status) : [];
  });
  readonly editable = computed(() => this.data.canEdit && this.chip()?.status !== 'DEACTIVATED');
  readonly needsUid = computed(() => this.task() === 'UID' || this.task() === 'REPLACE');
  readonly needsReason = computed(() => !!this.task() && this.task() !== 'LABEL');
  readonly normalizedUid = computed(() => normalizeNfcUid(this.newUid()));
  /** Statut après l'action (étape de confirmation). */
  readonly targetStatus = computed(() => {
    const t = this.task();
    return t && t in NFC_CHIP_ACTIONS
      ? NFC_CHIP_STATUS_LABELS[NFC_CHIP_ACTIONS[t as NfcChipAction].to]
      : '';
  });

  readonly errors = computed<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    if (this.needsReason() && this.reason().trim().length < 5) {
      out['reason'] = 'Indiquez le motif (5 caractères au moins).';
    }
    if (this.needsUid()) {
      const e = nfcUidError(this.newUid());
      if (e) out['uid'] = e;
      else if (normalizeNfcUid(this.newUid()) !== normalizeNfcUid(this.confirmUid())) {
        out['confirmUid'] = 'Les deux saisies ne correspondent pas.';
      } else if (this.task() === 'UID' && normalizeNfcUid(this.newUid()) === this.chip()?.uid) {
        out['uid'] = 'Identique à l’identifiant actuel.';
      }
    }
    return out;
  });
  readonly shownErrors = computed(() => (this.submitted() ? this.errors() : {}));

  readonly dialogIcon = computed<DialogIcon>(() =>
    this.text()?.danger ? 'alert' : this.task() ? 'shield' : 'check',
  );
  readonly dialogTone = computed<DialogTone>(() => (this.text()?.danger ? 'danger' : 'primary'));

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.chip.set(await this.api.nfcChip(this.data.chipId));
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
      this.ref.close();
    }
  }

  start(task: Task): void {
    this.task.set(task);
    this.step.set('form');
    this.submitted.set(false);
    this.reason.set('');
    this.newUid.set('');
    this.confirmUid.set('');
    this.label.set(task === 'LABEL' || task === 'REPLACE' ? (this.chip()?.label ?? '') : '');
  }

  back(): void {
    if (this.step() === 'review') this.step.set('form');
    else this.task.set(null);
  }

  /** Formulaire valide → étape de confirmation (le libellé s'enregistre directement). */
  next(): void {
    this.submitted.set(true);
    const first = Object.keys(this.errors())[0];
    if (first) {
      this.snackbar.error(this.errors()[first]!);
      document.getElementById(`mc-${first}`)?.focus();
      return;
    }
    if (this.task() === 'LABEL') void this.run();
    else this.step.set('review');
  }

  async run(): Promise<void> {
    const chip = this.chip()!;
    const task = this.task()!;
    const reason = this.reason().trim();
    const uid = normalizeNfcUid(this.newUid());
    this.running.set(true);
    try {
      if (task === 'LABEL') await this.api.updateNfcChip(chip.id, this.label().trim());
      else if (task === 'UID') {
        await this.api.changeNfcUid(chip.id, { uid, confirmUid: uid, reason });
      } else if (task === 'REPLACE') {
        await this.api.replaceNfcChip(chip.id, {
          uid,
          confirmUid: uid,
          reason,
          label: this.label().trim() || undefined,
        });
      } else await this.api.setNfcChipStatus(chip.id, { action: task, reason });
      this.ref.close(`${formatNfcUid(task === 'REPLACE' ? uid : chip.uid)} : ${TASKS[task].done}`);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
      this.step.set('form');
    } finally {
      this.running.set(false);
    }
  }

  historyMeta(h: { author: string | null; createdAt: string }): string {
    return `${h.author ?? 'Système'} · ${formatDateTime(h.createdAt)}`;
  }
}
