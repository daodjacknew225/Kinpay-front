import { Dialog } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VIRTUAL_CARD_OPERATION_LABELS } from '../../domain';
import type { CardTransactionDto, SpaceCardsDto, VirtualCardDto } from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { SpaceApiService } from '../../core/space/space-api.service';
import { SpaceStore } from '../../core/space/space.store';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { spaceMoney } from '../space-display';
import { CardActionDialog } from './card-action.dialog';
import type { CardAction, CardActionData } from './card-action.dialog';
import { CardRequestDrawer } from './card-request.drawer';
import type { CardRequestData } from './card-request.drawer';
import { VirtualCardComponent } from './virtual-card.ui';

/** Suivi d'une carte en création ou d'une opération en cours. */
export const CARD_POLL_MS = 5000;

/**
 * Rubrique « Mes cartes » de l'espace client (D51) : cartes virtuelles Visa en dollars émises par
 * ZiiroPay. Activation (niveau KYC 2), recharge et retrait depuis/vers le portefeuille en dollars
 * ou en francs au cours KinPay, numéro affiché sur code PIN, gel et dégel, derniers mouvements.
 */
@Component({
  selector: 'kp-space-cards-page',
  imports: [
    DatePipe,
    RouterLink,
    IconComponent,
    PageHeaderComponent,
    SpinnerComponent,
    VirtualCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header
      icon="card"
      title="Mes cartes"
      subtitle="Carte virtuelle Visa en dollars, pour payer en ligne."
    />
    <div class="page-body">
      @if (loading()) {
        <p class="loading loading--block"><kp-spinner [size]="24" /> Chargement de vos cartes…</p>
      } @else if (loadError(); as e) {
        <section class="card vc-state" data-error>
          <span class="vc-state__badge" aria-hidden="true"
            ><kp-icon name="alert" [size]="26"
          /></span>
          <h2>Cartes indisponibles</h2>
          <p>{{ e }}</p>
          <button type="button" class="btn btn--secondary" (click)="reload()">Réessayer</button>
        </section>
      } @else if (view(); as v) {
        @if (!v.enabled) {
          <section class="card vc-state" data-off>
            <span class="vc-state__badge" aria-hidden="true"
              ><kp-icon name="card" [size]="26"
            /></span>
            <h2>Bientôt disponible</h2>
            <p>Les cartes virtuelles ne sont pas encore ouvertes. Réessayez plus tard.</p>
            <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
          </section>
        } @else {
          @if (v.sandbox) {
            <p class="alert alert--info" data-sandbox>
              Mode test : les cartes créées sont fictives et ne permettent pas de payer.
            </p>
          }
          @if (v.kycLevel < v.requiredKycLevel) {
            <section class="card vc-state" data-kyc>
              <span class="vc-state__badge" aria-hidden="true"
                ><kp-icon name="shield" [size]="26"
              /></span>
              <h2>Vérifiez votre identité</h2>
              <p>
                La carte virtuelle est réservée aux comptes vérifiés au niveau
                {{ v.requiredKycLevel }} (pièce d’identité). Votre compte est au niveau
                {{ v.kycLevel }}.
              </p>
              <a class="btn btn--primary" [routerLink]="home() + '/profil'"
                >Vérifier mon identité</a
              >
            </section>
          } @else if (cards().length === 0) {
            <section class="card vc-intro" data-intro>
              <div class="vc-intro__text">
                <h2>Votre carte Visa virtuelle</h2>
                <ul role="list">
                  <li>
                    <kp-icon name="check" [size]="18" /> Payez sur les sites marchands du monde
                    entier.
                  </li>
                  <li>
                    <kp-icon name="check" [size]="18" /> Rechargez-la depuis votre portefeuille en
                    dollars ou en francs, au cours KinPay.
                  </li>
                  <li>
                    <kp-icon name="check" [size]="18" /> Gelez-la à tout moment, retirez son solde
                    vers votre portefeuille.
                  </li>
                </ul>
                @if (holderNote(); as n) {
                  <p class="alert" [class.alert--error]="n.error" [class.alert--info]="!n.error">
                    {{ n.text }}
                  </p>
                }
                <button
                  type="button"
                  class="btn btn--primary"
                  [disabled]="!v.canRequest"
                  (click)="openRequest()"
                  data-request
                >
                  <kp-icon name="plus" [size]="18" /> Activer ma carte
                </button>
                <span class="vc-intro__hint"
                  >Premier chargement minimum {{ usd(v.minIssueAmount) }}, frais affichés avant
                  confirmation.</span
                >
              </div>
            </section>
          } @else {
            <div class="vc-layout">
              <section class="vc-cards" aria-label="Mes cartes">
                @for (c of cards(); track c.id) {
                  <article class="card vc-item" [class.is-selected]="c.id === selectedId()">
                    <button
                      type="button"
                      class="vc-item__visual"
                      [attr.aria-pressed]="c.id === selectedId()"
                      aria-label="Afficher les mouvements de cette carte"
                      (click)="select(c)"
                    >
                      <kp-virtual-card [card]="c" />
                    </button>
                    @if (c.pendingOperation; as op) {
                      <p class="vc-item__pending" data-pending>
                        <kp-spinner /> {{ opLabel(op.kind) }} de {{ usd(op.cardAmount) }} en cours…
                      </p>
                    }
                    @if (c.status === 'FAILED' && c.statusReason) {
                      <p class="alert alert--error" data-failed>
                        {{ c.statusReason }} L’argent a été rendu sur votre portefeuille.
                      </p>
                    }
                    @if (c.status === 'ACTIVE' || c.status === 'FROZEN') {
                      <div class="vc-item__actions" role="group" aria-label="Actions de la carte">
                        <button
                          type="button"
                          class="btn btn--secondary btn--sm"
                          [disabled]="c.status !== 'ACTIVE' || !!c.pendingOperation"
                          (click)="act(c, 'FUND')"
                        >
                          <kp-icon name="arrow-down" [size]="16" /> Recharger
                        </button>
                        <button
                          type="button"
                          class="btn btn--secondary btn--sm"
                          [disabled]="c.status !== 'ACTIVE' || !!c.pendingOperation"
                          (click)="act(c, 'UNLOAD')"
                        >
                          <kp-icon name="arrow-up" [size]="16" /> Retirer
                        </button>
                        <button
                          type="button"
                          class="btn btn--secondary btn--sm"
                          [disabled]="c.status !== 'ACTIVE'"
                          (click)="act(c, 'REVEAL')"
                        >
                          <kp-icon name="eye" [size]="16" /> Voir le numéro
                        </button>
                        @if (c.status === 'ACTIVE') {
                          <button
                            type="button"
                            class="btn btn--secondary btn--sm"
                            [disabled]="busyId() === c.id"
                            (click)="freeze(c)"
                            data-freeze
                          >
                            <kp-icon name="lock" [size]="16" /> Geler
                          </button>
                        } @else {
                          <button
                            type="button"
                            class="btn btn--primary btn--sm"
                            (click)="act(c, 'UNFREEZE')"
                            data-unfreeze
                          >
                            <kp-icon name="lock" [size]="16" /> Dégeler
                          </button>
                        }
                      </div>
                    }
                  </article>
                }
                @if (v.canRequest) {
                  <button
                    type="button"
                    class="btn btn--secondary"
                    (click)="openRequest()"
                    data-request
                  >
                    <kp-icon name="plus" [size]="18" /> Activer une autre carte
                  </button>
                }
              </section>

              <section class="card vc-moves" aria-labelledby="vc-moves-title">
                <h2 id="vc-moves-title">Derniers mouvements</h2>
                @if (movesLoading()) {
                  <p class="loading"><kp-spinner /> Chargement…</p>
                } @else if (movesError(); as e) {
                  <p class="vc-moves__empty">{{ e }}</p>
                } @else if (moves().length === 0) {
                  <p class="vc-moves__empty" data-no-moves>Aucun mouvement sur cette carte.</p>
                } @else {
                  <ul class="vc-moves__list" role="list">
                    @for (t of moves(); track $index) {
                      <li>
                        <span class="vc-moves__what">
                          <strong>{{ t.merchant ?? t.description }}</strong>
                          @if (t.date) {
                            <small>{{ t.date | date: 'd MMM y, HH:mm' }}</small>
                          }
                        </span>
                        <span
                          class="vc-moves__amount tabular"
                          [class.is-credit]="t.type === 'CREDIT'"
                          >{{ t.type === 'CREDIT' ? '+' : '−' }} {{ usd(t.amount) }}</span
                        >
                      </li>
                    }
                  </ul>
                }
              </section>
            </div>
          }
        }
      }
    </div>
  `,
  styles: `
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .vc-state {
      max-width: 520px;
      margin: 24px auto;
      padding: 32px 24px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      text-align: center;
    }
    .vc-state h2 {
      margin: 0;
      font-size: 19px;
    }
    .vc-state p {
      margin: 0;
      color: var(--text-muted);
      line-height: 1.5;
    }
    .vc-state__badge {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      color: var(--primary);
      background: var(--primary-soft, rgba(44, 106, 230, 0.1));
    }
    .vc-intro {
      max-width: 620px;
      padding: 28px 24px;
    }
    .vc-intro__text {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 14px;
    }
    .vc-intro h2 {
      margin: 0;
      font-size: 20px;
    }
    .vc-intro ul {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
      line-height: 1.45;
    }
    .vc-intro li {
      display: flex;
      gap: 8px;
      align-items: flex-start;
    }
    .vc-intro li kp-icon {
      flex: none;
      margin-top: 2px;
      color: var(--success, #12a150);
    }
    .vc-intro__hint {
      color: var(--text-muted);
      font-size: 13px;
    }
    .vc-layout {
      display: grid;
      grid-template-columns: minmax(0, 420px) minmax(0, 1fr);
      gap: 20px;
      align-items: start;
    }
    @media (max-width: 900px) {
      .vc-layout {
        grid-template-columns: 1fr;
      }
    }
    .vc-cards {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .vc-item {
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      border: 2px solid transparent;
    }
    .vc-item.is-selected {
      border-color: var(--primary);
    }
    .vc-item__visual {
      padding: 0;
      border: 0;
      background: none;
      cursor: pointer;
      border-radius: 16px;
      text-align: left;
    }
    .vc-item__pending {
      margin: 0;
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--text-muted);
      font-size: 14px;
    }
    .vc-item__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .vc-moves {
      padding: 20px;
    }
    .vc-moves h2 {
      margin: 0 0 12px;
      font-size: 17px;
    }
    .vc-moves__empty {
      margin: 0;
      color: var(--text-muted);
    }
    .vc-moves__list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .vc-moves__list li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 10px 0;
      border-bottom: 1px solid var(--border);
    }
    .vc-moves__list li:last-child {
      border-bottom: 0;
    }
    .vc-moves__what {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .vc-moves__what strong {
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .vc-moves__what small {
      color: var(--text-muted);
    }
    .vc-moves__amount {
      font-weight: 700;
      white-space: nowrap;
    }
    .vc-moves__amount.is-credit {
      color: var(--success, #12a150);
    }
  `,
})
export class SpaceCardsPage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly dialog = inject(Dialog);
  private readonly overlay = inject(Overlay);
  private readonly snackbar = inject(SnackbarService);
  readonly home = inject(SpaceStore).home;

  readonly view = signal<SpaceCardsDto | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly busyId = signal<string | null>(null);
  readonly selectedId = signal<string | null>(null);
  readonly moves = signal<CardTransactionDto[]>([]);
  readonly movesLoading = signal(false);
  readonly movesError = signal<string | null>(null);

  /** Cartes affichées : les résiliées restent visibles (historique), sans actions. */
  readonly cards = computed(() => this.view()?.cards ?? []);

  /** Message sur la vérification du titulaire chez l'émetteur, avant la première carte. */
  readonly holderNote = computed(() => {
    const h = this.view()?.holder;
    if (h?.status === 'REJECTED') {
      return {
        error: true,
        text: `Votre identité a été refusée par l’émetteur : ${h.rejectionReason ?? 'motif non précisé'}. Corrigez vos informations et réessayez.`,
      };
    }
    return null;
  });

  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending = false;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stopPolling();
    });
  }

  ngOnInit(): void {
    void this.reload();
  }

  usd(v: string): string {
    return spaceMoney(v, 'USD');
  }

  opLabel(kind: keyof typeof VIRTUAL_CARD_OPERATION_LABELS): string {
    return VIRTUAL_CARD_OPERATION_LABELS[kind];
  }

  /** `moves` : relire aussi les mouvements (pas à chaque tour du suivi d'une opération). */
  async reload(moves = true): Promise<void> {
    this.loading.set(this.view() === null);
    this.loadError.set(null);
    try {
      this.apply(await this.api.cards(), moves);
    } catch (err) {
      if (this.view() === null) this.loadError.set(toApiError(err).message);
    } finally {
      this.loading.set(false);
    }
  }

  select(c: VirtualCardDto): void {
    if (this.selectedId() === c.id) return;
    this.selectedId.set(c.id);
    void this.loadMoves(c);
  }

  openRequest(): void {
    const v = this.view();
    if (!v) return;
    const ref = this.dialog.open<VirtualCardDto, CardRequestData>(CardRequestDrawer, {
      data: { view: v },
      panelClass: 'kp-drawer-panel',
      ariaLabelledBy: 'card-request-title',
      positionStrategy: this.overlay.position().global().right('0').top('0'),
      height: '100%',
    });
    ref.closed.subscribe((card) => {
      if (!card) return;
      this.snackbar.success(
        card.status === 'ACTIVE'
          ? 'Votre carte est activée.'
          : 'Votre carte est en cours de création.',
      );
      this.selectedId.set(card.id);
      void this.reload();
    });
  }

  act(card: VirtualCardDto, action: CardAction): void {
    const v = this.view();
    if (!v) return;
    const ref = this.dialog.open<boolean, CardActionData>(CardActionDialog, {
      data: { card, action, currencies: v.walletCurrencies, minFund: v.minFundAmount },
      panelClass: 'kp-dialog-panel',
    });
    ref.closed.subscribe((done) => {
      if (!done) return;
      const messages: Partial<Record<CardAction, string>> = {
        FUND: 'Recharge envoyée.',
        UNLOAD: 'Retrait envoyé vers votre portefeuille.',
        UNFREEZE: 'Votre carte est dégelée.',
      };
      const text = messages[action];
      if (text) this.snackbar.success(text);
      void this.reload();
    });
  }

  async freeze(card: VirtualCardDto): Promise<void> {
    this.busyId.set(card.id);
    try {
      await this.api.freezeCard(card.id);
      this.snackbar.success('Votre carte est gelée : aucun paiement n’est possible.');
      await this.reload();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.busyId.set(null);
    }
  }

  private apply(v: SpaceCardsDto, moves: boolean): void {
    const wasPending = this.pending;
    this.view.set(v);
    const cards = v.cards;
    let selected = cards.find((c) => c.id === this.selectedId());
    if (!selected) {
      selected = cards.find((c) => c.status === 'ACTIVE' || c.status === 'FROZEN') ?? cards[0];
      this.selectedId.set(selected?.id ?? null);
    }
    this.pending = cards.some((c) => c.status === 'PENDING' || !!c.pendingOperation);
    if (!selected) this.moves.set([]);
    else if (moves || (wasPending && !this.pending)) void this.loadMoves(selected);
    this.schedule(this.pending);
  }

  private async loadMoves(card: VirtualCardDto): Promise<void> {
    this.movesError.set(null);
    if (card.status !== 'ACTIVE' && card.status !== 'FROZEN') {
      this.moves.set([]);
      return;
    }
    this.movesLoading.set(this.moves().length === 0);
    try {
      const list = await this.api.cardTransactions(card.id);
      if (this.selectedId() === card.id) this.moves.set(list);
    } catch (err) {
      if (this.selectedId() === card.id) this.movesError.set(toApiError(err).message);
    } finally {
      this.movesLoading.set(false);
    }
  }

  private schedule(pending: boolean): void {
    this.stopPolling();
    if (!pending || this.destroyed) return;
    this.timer = setTimeout(() => void this.reload(false), CARD_POLL_MS);
  }

  private stopPolling(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
