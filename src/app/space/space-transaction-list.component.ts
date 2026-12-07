import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { formatDateTime } from '../domain';
import type { AccountType, SpaceTransactionDto } from '../domain';
import { IconComponent } from '../shared/ui/icon.component';
import { SpaceTransactionDialog } from './space-transaction.dialog';
import type { SpaceTransactionData } from './space-transaction.dialog';
import { signedNet, spaceNote, spaceTitle } from './space-display';

/** Liste d'opérations du titulaire (accueil, historique) ; un clic ouvre le détail. */
@Component({
  selector: 'kp-space-transaction-list',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="stl">
      @for (t of items(); track t.id) {
        <li>
          <button type="button" class="stl__row" (click)="open(t)">
            <span
              class="stl__icon"
              [class.stl__icon--in]="t.direction === 'CREDIT'"
              aria-hidden="true"
            >
              <kp-icon [name]="t.direction === 'CREDIT' ? 'plus' : 'arrow-right'" [size]="18" />
            </span>
            <span class="stl__text">
              <span class="stl__title">{{ title(t) }}</span>
              <span class="stl__meta">
                {{ date(t.createdAt) }}
                @if (note(t); as n) {
                  · {{ n }}
                }
                @if (t.reversed) {
                  · Annulée
                }
              </span>
            </span>
            <span
              class="stl__amount tabular"
              [class.stl__amount--in]="t.direction === 'CREDIT'"
              [class.stl__amount--void]="t.reversed"
              >{{
                masked() ? (t.direction === 'CREDIT' ? '+' : '−') + ' ••••' : signedNet(t)
              }}</span
            >
          </button>
        </li>
      } @empty {
        <li class="stl__empty">{{ empty() }}</li>
      }
    </ul>
  `,
  styles: `
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .stl {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .stl li + li {
      border-top: 1px solid var(--divider);
    }
    .stl__row {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 4px;
      background: none;
      border: 0;
      font: inherit;
      text-align: left;
      color: inherit;
      cursor: pointer;
      border-radius: 10px;
    }
    .stl__row:hover {
      background: var(--primary-soft);
    }
    .stl__icon {
      flex-shrink: 0;
      width: 38px;
      height: 38px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--divider);
      color: var(--text-body);
    }
    .stl__icon--in {
      background: var(--success-bg);
      color: var(--success-text);
    }
    .stl__text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .stl__title {
      font-weight: 600;
    }
    .stl__meta {
      font-size: 12.5px;
      color: var(--text-muted);
      line-height: 1.4;
    }
    .stl__amount {
      font-weight: 700;
      white-space: nowrap;
    }
    .stl__amount--in {
      color: var(--success-text);
    }
    .stl__amount--void {
      text-decoration: line-through;
      color: var(--text-muted);
    }
    .stl__empty {
      padding: 20px 4px;
      color: var(--text-muted);
      text-align: center;
    }
  `,
})
export class SpaceTransactionListComponent {
  private readonly dialog = inject(Dialog);

  readonly items = input.required<SpaceTransactionDto[]>();
  readonly viewer = input.required<AccountType>();
  readonly empty = input('Aucune opération pour le moment.');
  /** Montants masqués (« Masquer les soldes » de l'accueil). */
  readonly masked = input(false);

  readonly signedNet = signedNet;
  readonly date = formatDateTime;

  title(t: SpaceTransactionDto): string {
    return spaceTitle(t, this.viewer());
  }

  note(t: SpaceTransactionDto): string | null {
    return spaceNote(t, this.viewer());
  }

  open(t: SpaceTransactionDto): void {
    this.dialog.open<unknown, SpaceTransactionData>(SpaceTransactionDialog, {
      data: { id: t.id, viewer: this.viewer() },
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'space-tx-title',
    });
  }
}
