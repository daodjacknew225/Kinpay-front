import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { formatDateTime, formatPhone } from '../../domain';
import type { ActivationCodeDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

export interface ActivationCodeData {
  accountId: string;
  accountName: string;
  phone: string;
  /** Le titulaire a déjà un code PIN : le code sert à en choisir un nouveau (code PIN oublié). */
  activated: boolean;
}

/**
 * Code d'activation de l'espace web (D43) : généré après contrôle de la pièce d'identité,
 * affiché une seule fois, à remettre en main propre au titulaire.
 * Ferme avec `true` si un code a été généré (la fiche se recharge).
 */
@Component({
  selector: 'kp-activation-code-dialog',
  imports: [DialogShellComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-dialog-shell
      titleId="activation-code-title"
      title="Code d’activation"
      [subtitle]="data.accountName"
      [icon]="result() ? 'check' : 'shield'"
      [tone]="result() ? 'success' : 'primary'"
    >
      @if (result(); as r) {
        <p class="ac__text">Remettez ce code au titulaire, en main propre :</p>
        <p class="ac__code tabular" aria-live="polite">{{ grouped() }}</p>
        <ul class="ac__facts">
          <li>Valable jusqu’au {{ expires() }}, une seule fois.</li>
          <li>
            Sur <strong>app.kinpay.cd</strong>, « Première connexion », avec le numéro {{ phone }}.
          </li>
          <li>Ce code ne sera plus affiché : notez-le ou remettez-le maintenant.</li>
        </ul>
      } @else {
        <p class="ac__text">
          @if (data.activated) {
            Le titulaire a oublié son code PIN : ce code lui permettra d’en choisir un nouveau.
          } @else {
            Ce code permet au titulaire d’activer son espace web et de choisir son code PIN.
          }
        </p>
        <p class="alert alert--info ac__warn">
          Contrôlez d’abord la pièce d’identité du titulaire. Un nouveau code remplace le précédent.
        </p>
      }

      <ng-container ngProjectAs="[dialogFooter]">
        @if (result()) {
          <button type="button" class="btn btn--primary" (click)="ref.close(true)">
            J’ai remis le code
          </button>
        } @else {
          <button type="button" class="btn btn--secondary" (click)="ref.close()">Annuler</button>
          <button
            type="button"
            class="btn btn--primary"
            [disabled]="running()"
            [attr.aria-busy]="running() || null"
            (click)="generate()"
          >
            @if (running()) {
              <kp-spinner />
            }
            {{ running() ? 'Génération…' : 'Générer le code' }}
          </button>
        }
      </ng-container>
    </kp-dialog-shell>
  `,
  styles: `
    .ac__text {
      margin: 0;
      line-height: 1.5;
    }
    .ac__warn {
      margin: 16px 0 0;
    }
    .ac__code {
      margin: 16px 0;
      text-align: center;
      font-size: 34px;
      font-weight: 700;
      letter-spacing: 0.12em;
      font-variant-numeric: tabular-nums;
      padding: 16px;
      border-radius: 14px;
      background: var(--primary-soft);
      color: var(--primary);
    }
    .ac__facts {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13.5px;
      color: var(--text-body);
    }
  `,
})
export class ActivationCodeDialog {
  readonly data = inject<ActivationCodeData>(DIALOG_DATA);
  readonly ref = inject<DialogRef<boolean>>(DialogRef);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly result = signal<ActivationCodeDto | null>(null);
  readonly running = signal(false);
  readonly phone = formatPhone(this.data.phone);
  /** « 1234 5678 » */
  readonly grouped = computed(() => {
    const code = this.result()?.code ?? '';
    return `${code.slice(0, 4)} ${code.slice(4)}`;
  });
  readonly expires = computed(() => {
    const r = this.result();
    return r ? formatDateTime(r.expiresAt) : '';
  });

  async generate(): Promise<void> {
    this.running.set(true);
    try {
      this.result.set(await this.api.issueActivationCode(this.data.accountId));
      // Le code est affiché : fermer par Échap ou clic à côté le ferait perdre
      this.ref.disableClose = true;
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.running.set(false);
    }
  }
}
