import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { formatDateTime } from '../../domain';
import type { LedgerCheckDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { ledgerMoney } from './transactions-display';

/** Contrôle d'équilibre du grand livre, lancé à la demande (D41). */
@Component({
  selector: 'kp-ledger-check-dialog',
  imports: [DialogShellComponent, SpinnerComponent, BadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-dialog-shell
      titleId="ledger-check-title"
      title="Contrôle d’équilibre"
      [subtitle]="
        result() ? 'Effectué le ' + formatDateTime(result()!.checkedAt) : 'Contrôle en cours…'
      "
      [icon]="result() && !result()!.ok ? 'alert' : 'check'"
      [tone]="result() ? (result()!.ok ? 'success' : 'danger') : 'primary'"
    >
      @if (result(); as r) {
        <p class="lc__verdict" [class.lc__verdict--ko]="!r.ok" role="status">
          @if (r.ok) {
            Le grand livre est équilibré : chaque solde correspond à ses écritures et la somme de
            tous les portefeuilles vaut zéro dans chaque devise.
          } @else {
            Écart détecté : prévenez l’équipe technique avant toute nouvelle opération.
          }
        </p>
        <ul class="lc__list">
          @for (c of r.currencies; track c.currency) {
            <li>
              <span>Somme des soldes · {{ c.currency }}</span>
              <span class="tabular">{{ money(c.total, c.currency) }}</span>
              <kp-badge [variant]="c.ok ? 'success' : 'danger'">{{
                c.ok ? 'Équilibré' : 'Écart'
              }}</kp-badge>
            </li>
          } @empty {
            <li class="muted">Aucun portefeuille.</li>
          }
        </ul>
        @if (r.mismatches.length) {
          <h3 class="lc__subtitle">Soldes différents de leurs écritures</h3>
          <ul class="lc__list">
            @for (m of r.mismatches; track m.walletId) {
              <li>
                <span>{{ m.label }} · {{ m.currency }}</span>
                <span class="tabular"
                  >{{ money(m.balance, m.currency) }} au lieu de
                  {{ money(m.entriesTotal, m.currency) }}</span
                >
              </li>
            }
          </ul>
        }
        @if (r.unbalancedTransactions.length) {
          <h3 class="lc__subtitle">Transactions déséquilibrées</h3>
          <ul class="lc__list">
            @for (t of r.unbalancedTransactions; track t.id) {
              <li>{{ t.reference }}</li>
            }
          </ul>
        }
      } @else if (error(); as e) {
        <p class="field__error" role="alert">{{ e }}</p>
      } @else {
        <p class="loading"><kp-spinner [size]="18" /> Vérification des soldes…</p>
      }

      <ng-container ngProjectAs="[dialogFooter]">
        <button
          type="button"
          class="btn btn--secondary"
          [disabled]="!result() && !error()"
          (click)="run()"
        >
          Relancer
        </button>
        <button type="button" class="btn btn--primary" (click)="ref.close()">Fermer</button>
      </ng-container>
    </kp-dialog-shell>
  `,
  styles: `
    .lc__verdict {
      margin: 0;
      padding: 12px 14px;
      border-radius: var(--radius-sm);
      background: var(--success-bg);
      color: var(--success-text);
      font-size: 14px;
      line-height: 1.5;
    }
    .lc__verdict--ko {
      background: var(--danger-bg);
      color: var(--danger-text);
    }
    .lc__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 14px;
    }
    .lc__list li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
      padding: 8px 0;
      border-bottom: 1px solid var(--divider);
    }
    .lc__list li > span:first-child {
      flex: 1 1 180px;
    }
    .lc__subtitle {
      margin: 8px 0 0;
      font-size: 13px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted);
    }
  `,
})
export class LedgerCheckDialog {
  readonly ref = inject<DialogRef<void>>(DialogRef);
  private readonly api = inject(AdminApi);
  readonly formatDateTime = formatDateTime;

  readonly result = signal<LedgerCheckDto | null>(null);
  readonly error = signal<string | null>(null);

  constructor() {
    void this.run();
  }

  money(value: string, currency: string): string {
    return ledgerMoney(value, currency);
  }

  async run(): Promise<void> {
    this.result.set(null);
    this.error.set(null);
    try {
      this.result.set(await this.api.ledgerCheck());
    } catch (err) {
      this.error.set(toApiError(err).message);
    }
  }
}
