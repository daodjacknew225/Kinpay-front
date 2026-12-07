import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ACCOUNT_TYPE_LABELS, LEDGER_TRANSACTION_TYPE_LABELS, formatDateTime } from '../../domain';
import type { LedgerTransactionDetailDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import {
  LEDGER_TYPE_VARIANTS,
  channelText,
  ledgerMoney,
  newOperationKey,
  refLabel,
  signedAmount,
  signedEntry,
} from './transactions-display';

export interface TransactionDetailData {
  transactionId: string;
  /** « Transactions : valider » : contre-passation. */
  canReverse: boolean;
  /** Lien vers la fiche du compte (« Comptes : voir »). */
  canViewAccounts: boolean;
}

const MIN_REASON = 5;

/** Détail d'une transaction du grand livre : informations, écritures, contre-passation (D41). */
@Component({
  selector: 'kp-transaction-detail-dialog',
  imports: [FormsModule, RouterLink, DialogShellComponent, SpinnerComponent, BadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="dialog-form" (ngSubmit)="reverse()" novalidate>
      <kp-dialog-shell
        titleId="transaction-detail-title"
        [title]="reversing() ? 'Contre-passer la transaction' : 'Transaction'"
        [subtitle]="tx()?.reference ?? 'Chargement…'"
        [icon]="reversing() ? 'alert' : 'currency'"
        [tone]="reversing() ? 'danger' : 'primary'"
      >
        @if (tx(); as t) {
          @if (!reversing()) {
            <div class="td__head">
              <kp-badge [variant]="variants[t.type]">{{ typeLabels[t.type] }}</kp-badge>
              <strong class="td__amount tabular">{{ signedAmount(t) }}</strong>
            </div>
            <dl class="td__kv">
              <div>
                <dt>{{ t.recipient ? 'Expéditeur' : 'Compte' }}</dt>
                <dd>
                  @if (t.account; as a) {
                    @if (data.canViewAccounts) {
                      <a [routerLink]="['/admin/comptes', a.id]" (click)="ref.close()">{{
                        a.displayName
                      }}</a>
                    } @else {
                      {{ a.displayName }}
                    }
                    <span class="muted"> · {{ accountTypeLabels[a.type] }}</span>
                  } @else {
                    <span class="muted">—</span>
                  }
                </dd>
              </div>
              <div>
                <dt>Date</dt>
                <dd>
                  {{ formatDateTime(t.createdAt) }}{{ t.createdBy ? ' par ' + t.createdBy : '' }}
                </dd>
              </div>
              @if (t.recipient; as r) {
                <div>
                  <dt>Bénéficiaire</dt>
                  <dd>
                    @if (data.canViewAccounts) {
                      <a [routerLink]="['/admin/comptes', r.id]" (click)="ref.close()">{{
                        r.displayName
                      }}</a>
                    } @else {
                      {{ r.displayName }}
                    }
                  </dd>
                </div>
              }
              @if (channelText(t); as c) {
                <div>
                  <dt>Canal</dt>
                  <dd>
                    @if (t.agent && data.canViewAccounts) {
                      Chez l’agent
                      <a [routerLink]="['/admin/comptes', t.agent.id]" (click)="ref.close()">{{
                        t.agent.displayName
                      }}</a>
                    } @else {
                      {{ c }}
                    }
                  </dd>
                </div>
              }
              @if (t.fee !== '0') {
                <div>
                  <dt>
                    {{
                      t.type === 'TRANSFER'
                        ? 'Frais (payés par l’expéditeur)'
                        : 'Frais (payés par le client)'
                    }}
                  </dt>
                  <dd class="tabular">{{ money(t.fee, t.currency) }}</dd>
                </div>
              }
              @if (t.externalRef) {
                <div>
                  <dt>{{ refLabel(t) }}</dt>
                  <dd>{{ t.externalRef }}</dd>
                </div>
              }
              @if (t.reason) {
                <div>
                  <dt>
                    {{
                      t.type === 'ADJUSTMENT' || t.type === 'REVERSAL'
                        ? 'Motif'
                        : t.type === 'TRANSFER'
                          ? 'Note de l’expéditeur'
                          : 'Commentaire'
                    }}
                  </dt>
                  <dd>{{ t.reason }}</dd>
                </div>
              }
              @if (t.reverses; as r) {
                <div>
                  <dt>Annule</dt>
                  <dd>
                    <button type="button" class="link-button" (click)="open(r.id)">
                      {{ r.reference }}
                    </button>
                  </dd>
                </div>
              }
              @if (t.reversedBy; as r) {
                <div>
                  <dt>Contre-passée par</dt>
                  <dd>
                    <button type="button" class="link-button" (click)="open(r.id)">
                      {{ r.reference }}
                    </button>
                  </dd>
                </div>
              }
            </dl>

            <section aria-labelledby="td-entries-title">
              <h3 class="td__subtitle" id="td-entries-title">Écritures</h3>
              <div class="table-frame">
                <table class="table td__entries">
                  <caption class="visually-hidden">
                    Écritures de la transaction
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Portefeuille</th>
                      <th scope="col" class="num">Mouvement</th>
                      <th scope="col" class="num">Solde après</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (e of t.entries; track e.id) {
                      <tr>
                        <td>
                          {{ e.wallet.label }}
                          @if (e.wallet.internalKind) {
                            <span class="td__internal">compte interne</span>
                          }
                        </td>
                        <td
                          class="num tabular"
                          [class.td__credit]="!e.amount.startsWith('-')"
                          [class.td__debit]="e.amount.startsWith('-')"
                        >
                          {{ signedEntry(e.amount, t.currency) }}
                        </td>
                        <td class="num tabular">{{ money(e.balanceAfter, t.currency) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          } @else {
            <p class="td__text">
              Des écritures inverses annulent l’effet de
              <strong>{{ t.reference }}</strong> ({{ signedAmount(t) }}
              {{ t.account ? 'pour ' + t.account.displayName : '' }}). La transaction d’origine
              reste visible. Refusée si le compte n’a plus le solde nécessaire.
            </p>
            <div class="field">
              <label for="td-reason" class="field__label">Motif</label>
              <textarea
                id="td-reason"
                name="reason"
                class="textarea"
                rows="3"
                maxlength="500"
                placeholder="Ex. : versement non reçu par la banque…"
                [attr.aria-invalid]="reasonError() ? true : null"
                aria-describedby="td-reason-hint"
                [ngModel]="reason()"
                (ngModelChange)="reason.set($event)"
              ></textarea>
              @if (reasonError(); as e) {
                <span class="field__error" id="td-reason-hint">{{ e }}</span>
              } @else {
                <span class="field__hint" id="td-reason-hint">Inscrit au journal d'audit.</span>
              }
            </div>
          }
        } @else {
          <p class="loading"><kp-spinner [size]="18" /> Chargement…</p>
        }

        <ng-container ngProjectAs="[dialogFooter]">
          @if (reversing()) {
            <button type="button" class="btn btn--secondary" (click)="reversing.set(false)">
              Retour
            </button>
            <button
              type="submit"
              class="btn btn--danger"
              [disabled]="saving()"
              [attr.aria-busy]="saving() || null"
            >
              @if (saving()) {
                <kp-spinner />
              }
              {{ saving() ? 'Contre-passation…' : 'Contre-passer' }}
            </button>
          } @else {
            @if (reversible()) {
              <button type="button" class="btn btn--danger btn--plain" (click)="startReversal()">
                Contre-passer…
              </button>
            }
            <button type="button" class="btn btn--secondary" (click)="ref.close()">Fermer</button>
          }
        </ng-container>
      </kp-dialog-shell>
    </form>
  `,
  styles: `
    .td__head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .td__amount {
      font-size: 22px;
    }
    .td__kv {
      margin: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px 24px;
      font-size: 14px;
    }
    .td__kv dt {
      font-size: 12px;
      color: var(--text-muted);
    }
    .td__kv dd {
      margin: 2px 0 0;
      overflow-wrap: anywhere;
    }
    @media (max-width: 520px) {
      .td__kv {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .td__subtitle {
      margin: 0 0 8px;
      font-size: 13px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted);
    }
    .td__internal {
      display: block;
      font-size: 12px;
      color: var(--text-muted);
    }
    .td__credit {
      color: var(--success-text);
    }
    .td__debit {
      color: var(--danger-text);
    }
    .td__text {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
    }
  `,
})
export class TransactionDetailDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<TransactionDetailData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly typeLabels = LEDGER_TRANSACTION_TYPE_LABELS;
  readonly accountTypeLabels = ACCOUNT_TYPE_LABELS;
  readonly variants = LEDGER_TYPE_VARIANTS;
  readonly formatDateTime = formatDateTime;
  readonly signedAmount = signedAmount;
  readonly signedEntry = signedEntry;
  readonly channelText = channelText;
  readonly refLabel = refLabel;

  readonly tx = signal<LedgerTransactionDetailDto | null>(null);
  readonly reversing = signal(false);
  readonly reason = signal('');
  readonly submitted = signal(false);
  readonly saving = signal(false);
  private operationKey = newOperationKey();

  readonly reversible = computed(() => {
    const t = this.tx();
    return this.data.canReverse && !!t && t.type !== 'REVERSAL' && !t.reversedBy;
  });
  readonly reasonError = computed(() =>
    this.submitted() && this.reason().trim().length < MIN_REASON
      ? `Indiquez le motif (${MIN_REASON} caractères au moins).`
      : null,
  );

  constructor() {
    void this.open(this.data.transactionId);
  }

  money(value: string, currency: string): string {
    return ledgerMoney(value, currency);
  }

  /** Charge une transaction (celle d'origine, puis éventuellement sa contre-passation). */
  async open(id: string): Promise<void> {
    this.tx.set(null);
    try {
      this.tx.set(await this.api.transaction(id));
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
      this.ref.close();
    }
  }

  startReversal(): void {
    this.operationKey = newOperationKey();
    this.reason.set('');
    this.submitted.set(false);
    this.reversing.set(true);
    setTimeout(() => document.getElementById('td-reason')?.focus());
  }

  async reverse(): Promise<void> {
    const t = this.tx();
    if (!this.reversing() || !t) return;
    this.submitted.set(true);
    if (this.reasonError()) {
      document.getElementById('td-reason')?.focus();
      return;
    }
    this.saving.set(true);
    try {
      const result = await this.api.reverseTransaction(t.id, {
        reason: this.reason().trim(),
        idempotencyKey: this.operationKey,
      });
      this.ref.close(`${t.reference} contre-passée par ${result.reference}.`);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.saving.set(false);
    }
  }
}
