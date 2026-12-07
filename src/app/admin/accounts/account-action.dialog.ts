import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import type { DialogIcon, DialogTone } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

export type AccountAction = 'block' | 'unblock' | 'reset-pin';

export interface AccountActionData {
  action: AccountAction;
  accountId: string;
  accountName: string;
}

interface ActionText {
  title: string;
  message: string;
  label: string;
  /** Le motif est obligatoire (blocage) ou facultatif (commentaire). */
  required: boolean;
  placeholder: string;
  confirm: string;
  running: string;
  done: string;
  icon: DialogIcon;
  tone: DialogTone;
  danger: boolean;
}

const MIN_REASON = 5;

const TEXTS: Record<AccountAction, ActionText> = {
  block: {
    title: 'Bloquer le compte',
    message:
      'Le titulaire ne pourra plus se connecter ni effectuer d’opération tant que le compte reste bloqué.',
    label: 'Motif du blocage',
    required: true,
    placeholder: 'Ex. : activité suspecte signalée par le support…',
    confirm: 'Bloquer le compte',
    running: 'Blocage…',
    done: 'Compte bloqué.',
    icon: 'alert',
    tone: 'danger',
    danger: true,
  },
  unblock: {
    title: 'Débloquer le compte',
    message: 'Le titulaire retrouve l’accès à son compte et à ses opérations.',
    label: 'Commentaire (facultatif)',
    required: false,
    placeholder: 'Ex. : vérification terminée avec le titulaire…',
    confirm: 'Débloquer le compte',
    running: 'Déblocage…',
    done: 'Compte débloqué.',
    icon: 'check',
    tone: 'success',
    danger: false,
  },
  'reset-pin': {
    title: 'Réinitialiser le code PIN',
    message:
      'Le code PIN actuel ne fonctionnera plus et l’espace web du titulaire se ferme : il en choisira un nouveau avec un code d’activation remis en main propre. Le SMS de prévenance arrivera en phase 2.',
    label: 'Commentaire (facultatif)',
    required: false,
    placeholder: 'Ex. : à la demande du client, par téléphone…',
    confirm: 'Réinitialiser le code PIN',
    running: 'Réinitialisation…',
    done: 'Code PIN réinitialisé.',
    icon: 'shield',
    tone: 'warning',
    danger: false,
  },
};

/** Confirmation d'une action sur un compte, avec motif (blocage) ou commentaire, repris au journal. */
@Component({
  selector: 'kp-account-action-dialog',
  imports: [FormsModule, DialogShellComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="dialog-form" (ngSubmit)="submit()" novalidate>
      <kp-dialog-shell
        titleId="account-action-title"
        [title]="text.title"
        [subtitle]="data.accountName"
        [icon]="text.icon"
        [tone]="text.tone"
      >
        <p class="aa__text">{{ text.message }}</p>
        <div class="field">
          <label for="aa-reason" class="field__label">{{ text.label }}</label>
          <textarea
            id="aa-reason"
            name="reason"
            class="textarea"
            rows="3"
            maxlength="500"
            cdkFocusInitial
            [placeholder]="text.placeholder"
            [ngModel]="reason()"
            (ngModelChange)="reason.set($event)"
            [attr.aria-invalid]="error() ? true : null"
            aria-describedby="aa-reason-hint"
          ></textarea>
          @if (error(); as e) {
            <span class="field__error" id="aa-reason-hint">{{ e }}</span>
          } @else {
            <span class="field__hint" id="aa-reason-hint">
              Inscrit au journal d'audit{{ text.required ? '' : ' avec l’action' }}.
            </span>
          }
        </div>

        <ng-container ngProjectAs="[dialogFooter]">
          <button type="button" class="btn btn--secondary" (click)="ref.close()">Annuler</button>
          <button
            type="submit"
            class="btn"
            [class.btn--danger]="text.danger"
            [class.btn--primary]="!text.danger"
            [disabled]="running()"
            [attr.aria-busy]="running() || null"
          >
            @if (running()) {
              <kp-spinner />
            }
            {{ running() ? text.running : text.confirm }}
          </button>
        </ng-container>
      </kp-dialog-shell>
    </form>
  `,
  styles: `
    .aa__text {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
    }
  `,
})
export class AccountActionDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<AccountActionData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly text = TEXTS[this.data.action];
  readonly reason = signal('');
  readonly submitted = signal(false);
  readonly running = signal(false);

  readonly error = computed(() =>
    this.submitted() && this.text.required && this.reason().trim().length < MIN_REASON
      ? `Indiquez le motif du blocage (${MIN_REASON} caractères au moins).`
      : null,
  );

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.error()) {
      document.getElementById('aa-reason')?.focus();
      return;
    }
    const reason = this.reason().trim() || undefined;
    this.running.set(true);
    try {
      const id = this.data.accountId;
      if (this.data.action === 'block') await this.api.blockAccount(id, reason!);
      else if (this.data.action === 'unblock') await this.api.unblockAccount(id, reason);
      else await this.api.resetAccountPin(id, reason);
      this.ref.close(this.text.done);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.running.set(false);
    }
  }
}
