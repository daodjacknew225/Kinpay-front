import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SpaceWalletsDto } from '../domain';
import { toApiError } from '../core/api/api-error';
import { SpaceApiService } from '../core/space/space-api.service';
import { SpaceStore } from '../core/space/space.store';
import { CurrencyLogoComponent } from '../shared/ui/currency-logo.component';
import { SpinnerComponent } from '../shared/ui/spinner.component';
import { SpaceTransactionListComponent } from './space-transaction-list.component';
import { spaceMoney } from './space-display';

/** Accueil de l'espace (D43) : soldes par monnaie et dernières opérations. */
@Component({
  selector: 'kp-space-home-page',
  imports: [RouterLink, SpinnerComponent, SpaceTransactionListComponent, CurrencyLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sh">
      <div class="sh__hello">
        <h1>Bonjour {{ firstName() }}</h1>
        <p>Vos soldes et vos dernières opérations.</p>
      </div>

      @if (data(); as d) {
        <section class="sh__wallets" aria-label="Mes soldes">
          @for (w of d.wallets; track w.currency) {
            <article class="sh__wallet" [class.sh__wallet--off]="!w.currencyActive">
              <div class="sh__wallet-head">
                <kp-currency-logo [symbol]="w.symbol" [size]="28" />
                <span>{{ w.currency }}</span>
                @if (!w.currencyActive) {
                  <span class="sh__off">Monnaie suspendue</span>
                }
              </div>
              <strong class="sh__balance">{{ money(w.balance, w.currency, w.symbol) }}</strong>
              <span class="sh__label">{{
                isAgent() ? 'Fonds de roulement' : 'Solde disponible'
              }}</span>
            </article>
          }
        </section>

        <section class="card">
          <div class="card__head">
            <h2 class="card__title">Dernières opérations</h2>
            <a [routerLink]="home() + '/historique'">Tout l’historique</a>
          </div>
          <kp-space-transaction-list [items]="d.recent" [viewer]="viewer()" />
        </section>
      } @else if (error()) {
        <div class="card sh__error">
          <p>{{ error() }}</p>
          <button type="button" class="btn btn--secondary" (click)="load()">Réessayer</button>
        </div>
      } @else {
        <div class="sh__loading"><kp-spinner /></div>
      }
    </div>
  `,
  styles: `
    .sh {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .sh__hello h1 {
      font-size: 24px;
      font-weight: 700;
    }
    .sh__hello p {
      color: var(--text-muted);
      font-size: 13px;
      margin-top: 4px;
    }
    .sh__wallets {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 14px;
    }
    .sh__wallet {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      box-shadow: 0 2px 4px rgba(11, 31, 68, 0.04);
    }
    .sh__wallet--off {
      opacity: 0.7;
    }
    .sh__wallet-head {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      color: var(--text-body);
    }
    .sh__off {
      margin-left: auto;
      font-size: 11px;
      color: var(--warning-text);
    }
    .sh__balance {
      font-size: 26px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .sh__label {
      font-size: 12.5px;
      color: var(--text-muted);
    }
    .sh__loading {
      display: flex;
      justify-content: center;
      padding: 48px;
    }
    .sh__error {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      color: var(--danger-text);
    }
  `,
})
export class SpaceHomePage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly store = inject(SpaceStore);

  readonly data = signal<SpaceWalletsDto | null>(null);
  readonly error = signal<string | null>(null);
  readonly home = this.store.home;
  readonly viewer = computed(() => this.store.me()?.type ?? 'CLIENT');
  readonly isAgent = computed(() => this.viewer() === 'AGENT');
  readonly firstName = computed(() => {
    const me = this.store.me();
    return me?.type === 'MERCHANT' ? me.displayName : (me?.firstName ?? me?.displayName ?? '');
  });
  readonly money = spaceMoney;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      this.data.set(await this.api.wallets());
    } catch (err) {
      this.error.set(toApiError(err).message);
    }
  }
}
