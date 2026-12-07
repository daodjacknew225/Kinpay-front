import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SpaceMonthTotalsDto, SpaceWalletsDto } from '../domain';
import { toApiError } from '../core/api/api-error';
import { SpaceApiService } from '../core/space/space-api.service';
import { SpaceStore } from '../core/space/space.store';
import { CurrencyLogoComponent } from '../shared/ui/currency-logo.component';
import { IconComponent } from '../shared/ui/icon.component';
import { PageHeaderComponent } from '../shared/ui/page-header.component';
import { SpinnerComponent } from '../shared/ui/spinner.component';
import { SpaceTransactionListComponent } from './space-transaction-list.component';
import { spaceMoney } from './space-display';

/**
 * Accueil de l'espace (D43) : soldes par monnaie et dernières opérations ; pour un client, les
 * actions rapides dans la colonne de droite (D44). La salutation est dans l'en-tête du gabarit.
 */
@Component({
  selector: 'kp-space-home-page',
  imports: [
    RouterLink,
    SpinnerComponent,
    SpaceTransactionListComponent,
    CurrencyLogoComponent,
    IconComponent,
    PageHeaderComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header icon="home" title="Accueil" [subtitle]="subtitle()" />

    <div class="page-body">
      <div [class.page-split]="isClient()">
        <section class="sh__wallets" aria-label="Mes soldes">
          @if (data(); as d) {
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
                @if (monthOf(d, w.currency); as m) {
                  <span class="sh__month">
                    Ce mois-ci :
                    <span class="sh__in">+ {{ money(m.received, w.currency, w.symbol) }}</span>
                    ·
                    <span>− {{ money(m.sent, w.currency, w.symbol) }}</span>
                  </span>
                }
              </article>
            }
          } @else if (error()) {
            <div class="card sh__error">
              <p>{{ error() }}</p>
              <button type="button" class="btn btn--secondary" (click)="load()">Réessayer</button>
            </div>
          } @else {
            <div class="card sh__loading"><kp-spinner /></div>
          }
        </section>

        @if (isClient()) {
          <section class="card sh__quick-card" aria-labelledby="sh-quick">
            <h2 class="card__title" id="sh-quick">Actions rapides</h2>
            <nav class="sh__quick" aria-labelledby="sh-quick">
              <a class="sh__action" [routerLink]="home() + '/envoyer'">
                <span class="sh__action-icon" aria-hidden="true"
                  ><kp-icon name="send" [size]="20"
                /></span>
                Envoyer
              </a>
              <a class="sh__action" [routerLink]="home() + '/recevoir'">
                <span class="sh__action-icon" aria-hidden="true"
                  ><kp-icon name="qr" [size]="20"
                /></span>
                Recevoir
              </a>
              <a class="sh__action" [routerLink]="home() + '/destinataires'">
                <span class="sh__action-icon" aria-hidden="true"
                  ><kp-icon name="users" [size]="20"
                /></span>
                Destinataires
              </a>
            </nav>
          </section>
        }
      </div>

      @if (data(); as d) {
        <section class="card">
          <div class="card__head">
            <h2 class="card__title">Dernières opérations</h2>
            <a [routerLink]="home() + '/historique'">Tout l’historique</a>
          </div>
          <kp-space-transaction-list [items]="d.recent" [viewer]="viewer()" />
        </section>
      }
    </div>
  `,
  styles: `
    .sh__wallets {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 16px;
    }
    .sh__wallet {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 20px;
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
    .sh__month {
      font-size: 12px;
      color: var(--text-muted);
      border-top: 1px solid var(--border);
      padding-top: 8px;
      font-variant-numeric: tabular-nums;
    }
    .sh__in {
      color: var(--success-text);
    }
    .sh__quick-card .card__title {
      margin-bottom: 14px;
    }
    .sh__quick {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .sh__action {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 14px 6px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 14px;
      color: var(--text);
      text-decoration: none;
      font-size: 13.5px;
      font-weight: 600;
      box-shadow: 0 2px 4px rgba(11, 31, 68, 0.04);
    }
    .sh__action:hover {
      border-color: var(--primary);
    }
    .sh__action-icon {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      background: linear-gradient(135deg, #3b7bf0 0%, var(--primary) 60%);
    }
    .sh__loading,
    .sh__error {
      grid-column: 1 / -1;
    }
    .sh__loading {
      display: flex;
      justify-content: center;
      padding: 48px;
    }
    @media (max-width: 640px) {
      .sh__wallets {
        gap: 12px;
      }
      .sh__wallet {
        padding: 14px 16px;
        gap: 4px;
      }
      .sh__balance {
        font-size: 22px;
      }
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
  readonly isClient = computed(() => this.viewer() === 'CLIENT');
  readonly subtitle = computed(() =>
    this.isClient()
      ? 'Vos soldes, vos raccourcis et vos dernières opérations.'
      : 'Vos soldes et vos dernières opérations.',
  );
  readonly money = spaceMoney;

  ngOnInit(): void {
    void this.load();
  }

  /** Entrées et sorties du mois dans cette devise (absentes si rien n'a bougé). */
  monthOf(d: SpaceWalletsDto, currency: string): SpaceMonthTotalsDto | null {
    return d.month.find((m) => m.currency === currency) ?? null;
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
