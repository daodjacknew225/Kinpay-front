import { DIALOG_DATA } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { MOBILE_MONEY_OPERATOR_LABELS, formatDateTime } from '../domain';
import type { AccountType, SpaceTransactionDetailDto } from '../domain';
import { toApiError } from '../core/api/api-error';
import { SpaceApiService } from '../core/space/space-api.service';
import { BadgeComponent } from '../shared/ui/badge.component';
import { DialogShellComponent } from '../shared/ui/dialog-shell.component';
import { SpinnerComponent } from '../shared/ui/spinner.component';
import { counterpartLabel, signedNet, spaceMoney, spaceTitle } from './space-display';

export interface SpaceTransactionData {
  id: string;
  viewer: AccountType;
}

/** Détail d'une opération du titulaire (D43) : montants, frais, autre partie, solde après. */
@Component({
  selector: 'kp-space-transaction-dialog',
  imports: [DialogShellComponent, BadgeComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-dialog-shell
      titleId="space-tx-title"
      [title]="tx() ? title(tx()!) : 'Opération'"
      [subtitle]="tx()?.reference ?? 'Chargement…'"
      icon="currency"
    >
      @if (tx(); as t) {
        <div class="stx__head">
          <strong class="stx__amount tabular" [class.stx__amount--in]="t.direction === 'CREDIT'">{{
            signedNet(t)
          }}</strong>
          @if (t.reversed) {
            <kp-badge variant="neutral">Annulée</kp-badge>
          }
        </div>
        <dl class="stx__kv">
          <div>
            <dt>Date</dt>
            <dd>{{ date(t.createdAt) }}</dd>
          </div>
          <div>
            <dt>Montant de l’opération</dt>
            <dd class="tabular">{{ money(t.amount, t.currency) }}</dd>
          </div>
          @if (!(t.type === 'TRANSFER' && t.direction === 'CREDIT')) {
            <div>
              <dt>Frais</dt>
              <dd class="tabular">{{ money(t.fee, t.currency) }}</dd>
            </div>
          }
          @if (t.counterpart) {
            <div>
              <dt>{{ counterpartLabel(t, data.viewer) }}</dt>
              <dd>{{ t.counterpart }}</dd>
            </div>
          }
          @if (t.note) {
            <div>
              <dt>Note</dt>
              <dd>{{ t.note }}</dd>
            </div>
          }
          @if (t.operator) {
            <div>
              <dt>Opérateur</dt>
              <dd>{{ operators[t.operator] }}</dd>
            </div>
          }
          @if (t.externalRef) {
            <div>
              <dt>
                {{
                  t.channel === 'MOBILE_MONEY' ? 'Référence de l’opérateur' : 'Référence du reçu'
                }}
              </dt>
              <dd>{{ t.externalRef }}</dd>
            </div>
          }
          @if (t.reverses) {
            <div>
              <dt>Annule l’opération</dt>
              <dd>{{ t.reverses }}</dd>
            </div>
          }
          @if (t.balanceAfter !== null) {
            <div>
              <dt>Solde après l’opération</dt>
              <dd class="tabular">{{ money(t.balanceAfter, t.currency) }}</dd>
            </div>
          }
        </dl>
      } @else if (error()) {
        <p class="stx__error">{{ error() }}</p>
      } @else {
        <div class="stx__loading"><kp-spinner /></div>
      }
    </kp-dialog-shell>
  `,
  styles: `
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .stx__head {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
    }
    .stx__amount {
      font-size: 26px;
      font-weight: 700;
      color: var(--text);
    }
    .stx__amount--in {
      color: var(--success-text);
    }
    .stx__kv {
      margin: 0;
      display: grid;
      gap: 10px;
    }
    .stx__kv div {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--divider);
    }
    .stx__kv dt {
      color: var(--text-muted);
      font-size: 13px;
    }
    .stx__kv dd {
      margin: 0;
      font-weight: 600;
      text-align: right;
    }
    .stx__loading {
      display: flex;
      justify-content: center;
      padding: 24px;
    }
    .stx__error {
      color: var(--danger-text);
    }
  `,
})
export class SpaceTransactionDialog implements OnInit {
  readonly data = inject<SpaceTransactionData>(DIALOG_DATA);
  private readonly api = inject(SpaceApiService);

  readonly tx = signal<SpaceTransactionDetailDto | null>(null);
  readonly error = signal<string | null>(null);
  readonly operators = MOBILE_MONEY_OPERATOR_LABELS;
  readonly signedNet = signedNet;
  readonly counterpartLabel = counterpartLabel;
  readonly money = spaceMoney;
  readonly date = formatDateTime;

  title(t: SpaceTransactionDetailDto): string {
    return spaceTitle(t, this.data.viewer);
  }

  async ngOnInit(): Promise<void> {
    try {
      this.tx.set(await this.api.transaction(this.data.id));
    } catch (err) {
      this.error.set(toApiError(err).message);
    }
  }
}
