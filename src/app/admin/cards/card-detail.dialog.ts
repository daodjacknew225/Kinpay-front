import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CARD_HOLDER_STATUS_LABELS,
  MOBILE_MONEY_STATUS_LABELS,
  VIRTUAL_CARD_OPERATION_LABELS,
  VIRTUAL_CARD_STATUS_LABELS,
  formatDateTime,
  formatMoney,
  formatPhone,
} from '../../domain';
import type {
  AdminVirtualCardDto,
  AdminVirtualCardOperationDto,
  CardTransactionDto,
  MobileMoneyStatus,
  VirtualCardStatus,
} from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { BadgeComponent } from '../../shared/ui/badge.component';
import type { BadgeVariant } from '../../shared/ui/badge.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

export const VIRTUAL_CARD_VARIANTS: Record<VirtualCardStatus, BadgeVariant> = {
  PENDING: 'info',
  ACTIVE: 'success',
  FROZEN: 'warning',
  TERMINATED: 'neutral',
  FAILED: 'danger',
};

const OPERATION_VARIANTS: Record<MobileMoneyStatus, BadgeVariant> = {
  PENDING: 'warning',
  SUCCESS: 'success',
  FAILED: 'danger',
};

export interface CardDetailData {
  cardId: string;
  /** « Transactions : modifier » : geler, dégeler. */
  canEdit: boolean;
  /** « Transactions : valider » : résilier, régulariser une opération. */
  canApprove: boolean;
}

type Task =
  | { kind: 'freeze' | 'unfreeze' | 'terminate' }
  | { kind: 'resolve'; op: AdminVirtualCardOperationDto };

const TASK_TEXT = {
  freeze: {
    title: 'Geler la carte',
    intro: 'Aucun paiement n’est possible jusqu’au dégel. Le client peut dégeler sa carte.',
    confirm: 'Geler',
    done: 'Carte gelée.',
  },
  unfreeze: {
    title: 'Dégeler la carte',
    intro: 'La carte permet de nouveau de payer.',
    confirm: 'Dégeler',
    done: 'Carte dégelée.',
  },
  terminate: {
    title: 'Résilier la carte',
    intro:
      'Le solde de la carte est d’abord retiré vers le portefeuille en dollars du client, puis la carte est résiliée chez l’émetteur. Action définitive.',
    confirm: 'Résilier la carte',
    done: 'Carte résiliée.',
  },
  resolve: {
    title: 'Régulariser l’opération',
    intro:
      'L’émetteur n’a pas répondu. Vérifiez l’issue dans son tableau de bord, puis indiquez-la : en échec, l’argent du client lui est rendu ; réussie, l’opération est confirmée.',
    confirm: 'Enregistrer l’issue',
    done: 'Opération régularisée.',
  },
} as const;

/**
 * Console : détail d'une carte virtuelle (D51), ses opérations, ses mouvements chez ZiiroPay ;
 * gel, dégel, résiliation et régularisation d'une opération restée sans réponse (motif obligatoire).
 * Se ferme avec un message quand la carte a changé.
 */
@Component({
  selector: 'kp-card-detail-dialog',
  imports: [FormsModule, BadgeComponent, DialogShellComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-dialog-shell
      titleId="card-detail-title"
      [title]="task() ? text()!.title : 'Carte virtuelle'"
      [subtitle]="
        card() ? '•••• ' + (card()!.last4 ?? '····') + ' · ' + card()!.account.name : 'Chargement…'
      "
      [icon]="task()?.kind === 'terminate' ? 'alert' : 'shield'"
      [tone]="task()?.kind === 'terminate' ? 'danger' : 'primary'"
    >
      @if (card(); as c) {
        @if (task(); as t) {
          <p class="cd__intro">{{ text()!.intro }}</p>
          @if (t.kind === 'resolve') {
            <dl class="cd__kv">
              <div>
                <dt>Opération</dt>
                <dd>{{ opLabels[t.op.kind] }}</dd>
              </div>
              <div>
                <dt>Montant carte</dt>
                <dd class="tabular">{{ usd(t.op.cardAmount) }}</dd>
              </div>
              <div>
                <dt>Envoyée à l’émetteur</dt>
                <dd>{{ t.op.submittedAt ? formatDateTime(t.op.submittedAt) : 'Non' }}</dd>
              </div>
            </dl>
            <fieldset class="cd__outcome">
              <legend class="field__label">Issue constatée chez l’émetteur</legend>
              <label
                ><input type="radio" name="outcome" value="SUCCESS" [(ngModel)]="outcome" />
                Réussie</label
              >
              <label
                ><input type="radio" name="outcome" value="FAILED" [(ngModel)]="outcome" /> Échouée
                (rembourser le client)</label
              >
            </fieldset>
            @if (outcome === 'SUCCESS' && t.op.kind === 'ISSUE' && !c.providerId) {
              <div class="field">
                <label for="cd-provider" class="field__label"
                  >Identifiant de la carte chez l’émetteur (card_id)</label
                >
                <input
                  id="cd-provider"
                  class="input"
                  autocomplete="off"
                  [(ngModel)]="providerCardId"
                />
              </div>
            }
          }
          <div class="field">
            <label for="cd-reason" class="field__label">Motif</label>
            <textarea
              id="cd-reason"
              class="input"
              rows="3"
              maxlength="255"
              [(ngModel)]="reason"
            ></textarea>
          </div>
          @if (error(); as e) {
            <p class="alert alert--error" role="alert">{{ e }}</p>
          }
        } @else {
          <div class="cd__head">
            <span class="cd__number tabular">•••• {{ c.last4 ?? '····' }}</span>
            <kp-badge [variant]="variants[c.status]">{{ statusLabels[c.status] }}</kp-badge>
            <strong class="cd__balance tabular">{{ usd(c.balance) }}</strong>
          </div>
          <dl class="cd__kv">
            <div>
              <dt>Titulaire</dt>
              <dd>{{ c.holderName }}</dd>
            </div>
            <div>
              <dt>Client</dt>
              <dd>
                {{ c.account.name }}
                <span class="muted tabular">· {{ formatPhone(c.account.phone) }}</span>
              </dd>
            </div>
            <div>
              <dt>Identité chez l’émetteur</dt>
              <dd>{{ c.holderStatus ? holderLabels[c.holderStatus] : 'Non transmise' }}</dd>
            </div>
            <div>
              <dt>Identifiant chez l’émetteur</dt>
              <dd class="tabular">{{ c.providerId ?? '—' }}</dd>
            </div>
            <div>
              <dt>Expiration</dt>
              <dd class="tabular">{{ c.expiry ?? '—' }}</dd>
            </div>
            <div>
              <dt>Solde relevé</dt>
              <dd>{{ c.balanceCheckedAt ? formatDateTime(c.balanceCheckedAt) : 'Jamais' }}</dd>
            </div>
            <div>
              <dt>Créée</dt>
              <dd>{{ formatDateTime(c.createdAt) }}</dd>
            </div>
            @if (c.terminatedAt) {
              <div>
                <dt>Résiliée</dt>
                <dd>{{ formatDateTime(c.terminatedAt) }}</dd>
              </div>
            }
            @if (c.statusReason) {
              <div class="cd__wide">
                <dt>Motif</dt>
                <dd>{{ c.statusReason }}</dd>
              </div>
            }
          </dl>

          <h3 class="cd__subtitle">Opérations</h3>
          <div class="table-frame">
            <table class="table cd__table">
              <thead>
                <tr>
                  <th scope="col">Opération</th>
                  <th scope="col">Statut</th>
                  <th scope="col" class="num">Carte</th>
                  <th scope="col" class="num">Portefeuille</th>
                  <th scope="col">Date</th>
                  <th scope="col" class="actions"><span class="visually-hidden">Action</span></th>
                </tr>
              </thead>
              <tbody>
                @for (op of c.operations; track op.id) {
                  <tr>
                    <td>
                      {{ opLabels[op.kind] }}
                      @if (op.failureReason) {
                        <span class="cd__sub">{{ op.failureReason }}</span>
                      }
                    </td>
                    <td>
                      <kp-badge [variant]="opVariants[op.status]">{{
                        opStatusLabels[op.status]
                      }}</kp-badge>
                    </td>
                    <td class="num tabular">{{ usd(op.cardAmount) }}</td>
                    <td class="num tabular">
                      {{ money(op.accountAmount, op.currency) }}
                      @if (op.fee !== '0' && op.fee !== '0.00') {
                        <span class="cd__sub">dont frais {{ money(op.fee, op.currency) }}</span>
                      }
                    </td>
                    <td class="nowrap">{{ formatDateTime(op.createdAt) }}</td>
                    <td class="actions">
                      @if (op.status === 'PENDING' && data.canApprove) {
                        <button
                          type="button"
                          class="row-link"
                          (click)="start({ kind: 'resolve', op })"
                          data-resolve
                        >
                          Régulariser
                        </button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="muted">Aucune opération.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          @if (c.providerId) {
            <h3 class="cd__subtitle">Mouvements chez l’émetteur</h3>
            @if (moves(); as list) {
              @if (list.length === 0) {
                <p class="muted">Aucun mouvement.</p>
              } @else {
                <ul class="cd__moves" role="list">
                  @for (m of list; track $index) {
                    <li>
                      <span
                        >{{ m.merchant ?? m.description
                        }}<span class="cd__sub"
                          >{{ m.date ? formatDateTime(m.date) : ''
                          }}{{ m.status ? ' · ' + m.status : '' }}</span
                        ></span
                      >
                      <span class="tabular"
                        >{{ m.type === 'CREDIT' ? '+' : '−' }} {{ usd(m.amount) }}</span
                      >
                    </li>
                  }
                </ul>
              }
            } @else {
              <button
                type="button"
                class="btn btn--secondary btn--sm"
                [disabled]="movesLoading()"
                (click)="loadMoves()"
              >
                @if (movesLoading()) {
                  <kp-spinner />
                }
                Afficher les mouvements
              </button>
            }
          }
          @if (error(); as e) {
            <p class="alert alert--error" role="alert">{{ e }}</p>
          }
        }
      } @else if (error(); as e) {
        <p class="alert alert--error" role="alert">{{ e }}</p>
      } @else {
        <p class="loading"><kp-spinner /> Chargement…</p>
      }

      <div dialogFooter class="cd__footer">
        @if (task()) {
          <button type="button" class="btn btn--secondary" (click)="cancel()">Annuler</button>
          <button
            type="button"
            class="btn"
            [class.btn--danger]="task()!.kind === 'terminate'"
            [class.btn--primary]="task()!.kind !== 'terminate'"
            [disabled]="busy()"
            (click)="confirm()"
            data-confirm
          >
            @if (busy()) {
              <kp-spinner />
            }
            {{ text()!.confirm }}
          </button>
        } @else {
          @if (card(); as c) {
            @if (data.canEdit && c.status === 'ACTIVE') {
              <button
                type="button"
                class="btn btn--secondary"
                (click)="start({ kind: 'freeze' })"
                data-freeze
              >
                Geler
              </button>
            }
            @if (data.canEdit && c.status === 'FROZEN') {
              <button
                type="button"
                class="btn btn--secondary"
                (click)="start({ kind: 'unfreeze' })"
                data-unfreeze
              >
                Dégeler
              </button>
            }
            @if (
              data.canApprove &&
              (c.status === 'ACTIVE' || c.status === 'FROZEN') &&
              !c.pendingOperation
            ) {
              <button
                type="button"
                class="btn btn--danger"
                (click)="start({ kind: 'terminate' })"
                data-terminate
              >
                Résilier
              </button>
            }
          }
          <button type="button" class="btn btn--primary" (click)="close()">Fermer</button>
        }
      </div>
    </kp-dialog-shell>
  `,
  styles: `
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .muted {
      color: var(--text-muted);
    }
    .cd__head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      margin-bottom: 14px;
    }
    .cd__number {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .cd__balance {
      margin-left: auto;
      font-size: 20px;
    }
    .cd__kv {
      margin: 0 0 14px;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px 24px;
      font-size: 14px;
    }
    .cd__kv dt {
      font-size: 12px;
      color: var(--text-muted);
    }
    .cd__kv dd {
      margin: 2px 0 0;
      overflow-wrap: anywhere;
    }
    .cd__wide {
      grid-column: 1 / -1;
    }
    .cd__intro {
      margin: 0 0 14px;
      line-height: 1.5;
    }
    .cd__subtitle {
      margin: 16px 0 8px;
      font-size: 15px;
    }
    .cd__sub {
      display: block;
      font-size: 12px;
      color: var(--text-muted);
    }
    .cd__outcome {
      border: 0;
      margin: 0 0 14px;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .cd__moves {
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 14px;
    }
    .cd__moves li {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 0;
      border-bottom: 1px solid var(--border);
    }
    .cd__footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 10px;
    }
  `,
})
export class CardDetailDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<CardDetailData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);

  readonly variants = VIRTUAL_CARD_VARIANTS;
  readonly statusLabels = VIRTUAL_CARD_STATUS_LABELS;
  readonly holderLabels = CARD_HOLDER_STATUS_LABELS;
  readonly opLabels = VIRTUAL_CARD_OPERATION_LABELS;
  readonly opStatusLabels = MOBILE_MONEY_STATUS_LABELS;
  readonly opVariants = OPERATION_VARIANTS;
  readonly formatDateTime = formatDateTime;
  readonly formatPhone = formatPhone;

  readonly card = signal<AdminVirtualCardDto | null>(null);
  readonly task = signal<Task | null>(null);
  readonly text = computed(() => {
    const t = this.task();
    return t ? TASK_TEXT[t.kind] : null;
  });
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly moves = signal<CardTransactionDto[] | null>(null);
  readonly movesLoading = signal(false);

  reason = '';
  outcome: 'SUCCESS' | 'FAILED' = 'FAILED';
  providerCardId = '';
  /** Dernier changement fait dans la fenêtre (rendu à la fermeture). */
  private done: string | undefined;

  constructor() {
    void this.load();
  }

  usd(v: string): string {
    return formatMoney(v, 'USD');
  }

  money(v: string, currency: string): string {
    return formatMoney(v, currency);
  }

  start(task: Task): void {
    this.error.set(null);
    this.reason = '';
    this.outcome = 'FAILED';
    this.providerCardId = '';
    this.task.set(task);
  }

  cancel(): void {
    this.error.set(null);
    this.task.set(null);
  }

  close(): void {
    this.ref.close(this.done);
  }

  async loadMoves(): Promise<void> {
    this.movesLoading.set(true);
    this.error.set(null);
    try {
      this.moves.set(await this.api.virtualCardMovements(this.data.cardId));
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.movesLoading.set(false);
    }
  }

  async confirm(): Promise<void> {
    const t = this.task();
    if (!t || this.busy()) return;
    const reason = this.reason.trim();
    if (reason.length < 3) {
      this.error.set('Indiquez le motif.');
      return;
    }
    const providerCardId = this.providerCardId.trim();
    const needsId =
      t.kind === 'resolve' &&
      this.outcome === 'SUCCESS' &&
      t.op.kind === 'ISSUE' &&
      !this.card()?.providerId;
    if (needsId && providerCardId.length < 8) {
      this.error.set('Indiquez l’identifiant de la carte chez l’émetteur.');
      return;
    }
    this.error.set(null);
    this.busy.set(true);
    try {
      const card =
        t.kind === 'resolve'
          ? await this.api.resolveCardOperation(t.op.id, {
              outcome: this.outcome,
              reason,
              ...(needsId ? { providerCardId } : {}),
            })
          : await this.api.virtualCardAction(this.data.cardId, t.kind, { reason });
      this.card.set(card);
      this.done = TASK_TEXT[t.kind].done;
      this.task.set(null);
    } catch (err) {
      const e = toApiError(err);
      this.error.set(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.busy.set(false);
    }
  }

  private async load(): Promise<void> {
    try {
      this.card.set(await this.api.virtualCard(this.data.cardId));
    } catch (err) {
      this.error.set(toApiError(err).message);
    }
  }
}
