import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { LedgerTransactionType, SpaceTransactionListResponse } from '../domain';
import { toApiError } from '../core/api/api-error';
import { SpaceApiService } from '../core/space/space-api.service';
import { SpaceStore } from '../core/space/space.store';
import { PageHeaderComponent } from '../shared/ui/page-header.component';
import { SpinnerComponent } from '../shared/ui/spinner.component';
import { SpaceTransactionListComponent } from './space-transaction-list.component';

const PAGE_SIZE = 20;

/** Types proposés dans le filtre, selon l'espace. */
const TYPE_OPTIONS: Record<'CLIENT' | 'AGENT', { value: LedgerTransactionType; label: string }[]> =
  {
    CLIENT: [
      { value: 'DEPOSIT', label: 'Dépôts' },
      { value: 'WITHDRAWAL', label: 'Retraits' },
      { value: 'TRANSFER', label: 'Envois entre clients' },
      { value: 'ADJUSTMENT', label: 'Ajustements' },
      { value: 'REVERSAL', label: 'Annulations' },
    ],
    AGENT: [
      { value: 'DEPOSIT', label: 'Dépôts de clients' },
      { value: 'WITHDRAWAL', label: 'Retraits de clients' },
      { value: 'AGENT_FUNDING', label: 'Approvisionnements' },
      { value: 'AGENT_DEFUNDING', label: 'Remises de liquide' },
      { value: 'ADJUSTMENT', label: 'Ajustements' },
      { value: 'REVERSAL', label: 'Annulations' },
    ],
  };

/** Historique du titulaire (D43) : filtres par type, monnaie et dates ; pages de 20. */
@Component({
  selector: 'kp-space-history-page',
  imports: [FormsModule, PageHeaderComponent, SpinnerComponent, SpaceTransactionListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header
      icon="list"
      title="Historique"
      subtitle="Toutes vos opérations, filtrées par type, monnaie ou dates."
    />

    <div class="page-body">
      <section class="card">
        <div class="filters" role="search" aria-label="Filtrer l’historique">
          <div class="field">
            <label class="field__label" for="f-type">Opération</label>
            <select id="f-type" class="select" [(ngModel)]="type" (ngModelChange)="reload()">
              <option value="">Toutes les opérations</option>
              @for (o of typeOptions(); track o.value) {
                <option [value]="o.value">{{ o.label }}</option>
              }
            </select>
          </div>
          @if (currencies().length > 1) {
            <div class="field">
              <label class="field__label" for="f-cur">Monnaie</label>
              <select id="f-cur" class="select" [(ngModel)]="currency" (ngModelChange)="reload()">
                <option value="">Toutes les monnaies</option>
                @for (c of currencies(); track c) {
                  <option [value]="c">{{ c }}</option>
                }
              </select>
            </div>
          }
          <div class="field">
            <label class="field__label" for="f-from">Du</label>
            <input
              id="f-from"
              type="date"
              class="input"
              [(ngModel)]="from"
              (ngModelChange)="reload()"
            />
          </div>
          <div class="field">
            <label class="field__label" for="f-to">Au</label>
            <input
              id="f-to"
              type="date"
              class="input"
              [(ngModel)]="to"
              (ngModelChange)="reload()"
            />
          </div>
        </div>

        @if (data(); as d) {
          <div [attr.aria-busy]="loading() || null">
            <kp-space-transaction-list
              [items]="d.items"
              [viewer]="viewer()"
              empty="Aucune opération ne correspond à ces critères."
            />
          </div>
          <div class="pager">
            <span aria-live="polite">{{ range() }}</span>
            <div class="pager__buttons">
              <button
                type="button"
                class="btn btn--secondary btn--sm btn--plain"
                [disabled]="page() <= 1 || loading()"
                (click)="goTo(-1)"
              >
                Précédent
              </button>
              <button
                type="button"
                class="btn btn--secondary btn--sm btn--plain"
                [disabled]="!hasNext() || loading()"
                (click)="goTo(1)"
              >
                Suivant
              </button>
            </div>
          </div>
        } @else if (error()) {
          <p class="sh-error">{{ error() }}</p>
        } @else {
          <div class="sh-loading"><kp-spinner /></div>
        }
      </section>
    </div>
  `,
  styles: `
    .filters {
      margin-bottom: 8px;
    }
    .sh-loading {
      display: flex;
      justify-content: center;
      padding: 32px;
    }
    .sh-error {
      color: var(--danger-text);
      padding: 16px 0;
    }
  `,
})
export class SpaceHistoryPage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly store = inject(SpaceStore);

  readonly viewer = computed(() => this.store.me()?.type ?? 'CLIENT');
  readonly typeOptions = computed(
    () => TYPE_OPTIONS[this.viewer() === 'AGENT' ? 'AGENT' : 'CLIENT'],
  );

  type = '';
  currency = '';
  from = '';
  to = '';
  readonly page = signal(1);
  readonly data = signal<SpaceTransactionListResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly hasNext = computed(() => {
    const d = this.data();
    return !!d && d.page * d.pageSize < d.total;
  });
  readonly range = computed(() => {
    const d = this.data();
    if (!d || d.total === 0) return '0 opération';
    const start = (d.page - 1) * d.pageSize + 1;
    const end = Math.min(d.total, d.page * d.pageSize);
    return `${start}–${end} sur ${d.total} opération${d.total > 1 ? 's' : ''}`;
  });

  /** Monnaies du titulaire (filtre affiché s'il en a plusieurs). */
  readonly currencies = signal<string[]>([]);

  ngOnInit(): void {
    void this.load();
    this.api
      .wallets()
      .then((w) => this.currencies.set(w.wallets.map((x) => x.currency)))
      .catch(() => undefined);
  }

  reload(): void {
    this.page.set(1);
    void this.load();
  }

  goTo(delta: number): void {
    this.page.update((p) => Math.max(1, p + delta));
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.data.set(
        await this.api.transactions({
          type: this.type,
          currency: this.currency,
          from: this.from,
          to: this.to,
          page: this.page(),
          pageSize: PAGE_SIZE,
        }),
      );
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.loading.set(false);
    }
  }
}
