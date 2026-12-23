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
import { firstValueFrom } from 'rxjs';
import { VIRTUAL_CARD_OPERATION_LABELS, VIRTUAL_CARD_STATUS_LABELS } from '../../domain';
import type {
  CardTransactionDto,
  SpaceCardsDto,
  VirtualCardDto,
  VirtualCardStatus,
} from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { SpaceApiService } from '../../core/space/space-api.service';
import { SpaceStore } from '../../core/space/space.store';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { ConfirmDialog } from '../../shared/ui/confirm.dialog';
import type { ConfirmData } from '../../shared/ui/confirm.dialog';
import type { BadgeVariant } from '../../shared/ui/badge.component';
import { IconComponent } from '../../shared/ui/icon.component';
import type { IconName } from '../../shared/ui/icon.component';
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

const STATUS_VARIANTS: Record<VirtualCardStatus, BadgeVariant> = {
  PENDING: 'info',
  ACTIVE: 'success',
  FROZEN: 'warning',
  TERMINATED: 'neutral',
  FAILED: 'danger',
};

const FEATURES: readonly { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'card',
    title: 'Paiements en ligne',
    text: 'Abonnements, achats et réservations sur les sites du monde entier.',
  },
  {
    icon: 'swap',
    title: 'Rechargée en dollars ou en francs',
    text: 'Depuis votre portefeuille, au cours KinPay, montants affichés avant de valider.',
  },
  {
    icon: 'lock',
    title: 'Vous gardez la main',
    text: 'Gelez-la en un geste, retirez son solde vers votre portefeuille à tout moment.',
  },
];

const STEPS: readonly { title: string; text: string }[] = [
  { title: 'Vos informations', text: 'Quelques questions pour vérifier votre identité.' },
  { title: 'Activation', text: 'Seuls les frais d’activation sont prélevés.' },
  {
    title: 'Recharge',
    text: 'Chargez-la ensuite du montant de votre choix, en dollars ou en francs.',
  },
];

/**
 * Rubrique « Mes cartes » de l'espace client (D51) : carte virtuelle Visa en dollars. Activation
 * (niveau KYC 2), recharge et retrait depuis/vers le portefeuille en dollars ou en francs au cours
 * KinPay, numéro affiché sur code PIN, gel et dégel, derniers mouvements.
 */
@Component({
  selector: 'kp-space-cards-page',
  imports: [
    DatePipe,
    RouterLink,
    BadgeComponent,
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
      subtitle="Votre carte Visa virtuelle en dollars, pour payer en ligne."
    >
      @if (view()?.canRequest && cards().length > 0) {
        <button type="button" class="btn btn--primary" (click)="openRequest()" data-request>
          <kp-icon name="plus" [size]="18" /> Activer une autre carte
        </button>
      }
    </kp-page-header>

    <div class="page-body vx">
      @if (loading()) {
        <p class="loading loading--block"><kp-spinner [size]="24" /> Chargement de vos cartes…</p>
      } @else if (loadError(); as e) {
        <section class="card vx-state" data-error>
          <span class="vx-state__icon vx-state__icon--warn" aria-hidden="true"
            ><kp-icon name="alert" [size]="28"
          /></span>
          <h2>Cartes indisponibles</h2>
          <p>{{ e }}</p>
          <button type="button" class="btn btn--secondary" (click)="reload()">Réessayer</button>
        </section>
      } @else if (view(); as v) {
        @if (!v.enabled) {
          <section class="card vx-state" data-off>
            <span class="vx-state__icon" aria-hidden="true"
              ><kp-icon name="card" [size]="28"
            /></span>
            <span class="vx-state__tag">Bientôt</span>
            <h2>La carte virtuelle arrive</h2>
            <p>Les cartes virtuelles ne sont pas encore ouvertes. Revenez un peu plus tard.</p>
            <a class="btn btn--secondary" [routerLink]="home()">Retour à l’accueil</a>
          </section>
        } @else {
          @if (cards().length === 0) {
            <!-- Présentation, avant la première carte -->
            <section
              class="vx-hero"
              [attr.data-intro]="kycOk() ? '' : null"
              [attr.data-kyc]="kycOk() ? null : ''"
            >
              <div class="vx-hero__text">
                <span class="vx-hero__eyebrow">Carte Visa virtuelle</span>
                <h2 class="vx-hero__title">Payez en ligne partout dans le monde</h2>
                <p class="vx-hero__lead">
                  Une carte en dollars, créée en quelques minutes et rechargée depuis votre
                  portefeuille KinPay.
                </p>
                @if (!kycOk()) {
                  <p class="vx-hero__note">
                    <kp-icon name="shield" [size]="18" />
                    <span
                      >Réservée aux comptes vérifiés au niveau {{ v.requiredKycLevel }} (pièce
                      d’identité). Votre compte est au niveau {{ v.kycLevel }}.</span
                    >
                  </p>
                  <a class="btn vx-hero__cta" [routerLink]="home() + '/identite'" data-kyc-link>
                    Vérifier mon identité <kp-icon name="arrow-right" [size]="18" />
                  </a>
                } @else {
                  @if (holderNote(); as n) {
                    <p class="vx-hero__note vx-hero__note--error" role="alert">
                      <kp-icon name="alert" [size]="18" /> <span>{{ n }}</span>
                    </p>
                  }
                  <button
                    type="button"
                    class="btn vx-hero__cta"
                    [disabled]="!v.canRequest"
                    (click)="openRequest()"
                    data-request
                  >
                    <kp-icon name="plus" [size]="18" /> Activer ma carte
                  </button>
                  <span class="vx-hero__hint"
                    >Frais d’activation affichés avant de valider · vous chargez la carte
                    ensuite</span
                  >
                }
              </div>
              <div class="vx-hero__visual" aria-hidden="true">
                <kp-virtual-card [card]="demo()" [hideBalance]="true" />
              </div>
            </section>

            <ul class="vx-features" role="list">
              @for (f of features; track f.title) {
                <li class="card vx-feature">
                  <span class="vx-feature__icon" aria-hidden="true"
                    ><kp-icon [name]="f.icon" [size]="20"
                  /></span>
                  <strong>{{ f.title }}</strong>
                  <span>{{ f.text }}</span>
                </li>
              }
            </ul>

            <section class="card vx-steps" aria-labelledby="vx-steps-title">
              <h2 class="vx-section-title" id="vx-steps-title">Comment ça marche</h2>
              <ol class="vx-steps__list">
                @for (s of steps; track s.title; let i = $index) {
                  <li>
                    <span class="vx-steps__num" aria-hidden="true">{{ i + 1 }}</span>
                    <span>
                      <strong>{{ s.title }}</strong>
                      <span class="vx-muted">{{ s.text }}</span>
                    </span>
                  </li>
                }
              </ol>
            </section>
          } @else {
            <!-- Cartes du client -->
            @if (cards().length > 1) {
              <div class="vx-picker" role="group" aria-label="Choisir une carte">
                @for (c of cards(); track c.id) {
                  <button
                    type="button"
                    class="vx-pick"
                    [class.is-selected]="c.id === selectedId()"
                    [attr.aria-pressed]="c.id === selectedId()"
                    (click)="select(c)"
                  >
                    <span class="vx-pick__mini" aria-hidden="true"></span>
                    <span class="vx-pick__text">
                      <strong class="tabular">•••• {{ c.last4 ?? '····' }}</strong>
                      <span>{{ statusLabels[c.status] }}</span>
                    </span>
                  </button>
                }
              </div>
            }

            @if (selected(); as c) {
              <section class="vx-main" aria-label="Ma carte">
                <div class="vx-main__visual">
                  <kp-virtual-card [card]="c" />
                </div>

                <div class="card vx-panel">
                  <div class="vx-panel__head">
                    <span class="vx-panel__label">Solde disponible</span>
                    <kp-badge [variant]="variants[c.status]">{{ statusLabels[c.status] }}</kp-badge>
                  </div>
                  <strong class="vx-panel__balance tabular">{{ usd(c.balance) }}</strong>
                  @if (c.balanceCheckedAt) {
                    <span class="vx-muted vx-panel__time"
                      >Mis à jour à {{ c.balanceCheckedAt | date: 'HH:mm' }}</span
                    >
                  }

                  @if (c.status === 'PENDING' && completionLink(); as link) {
                    <div class="vx-banner vx-banner--action" data-complete-kyc>
                      <kp-icon name="shield-check" [size]="20" />
                      <span
                        ><strong>Dernière étape :</strong> terminez la vérification de votre
                        identité chez l’émetteur de la carte. Votre carte sera créée juste
                        après.</span
                      >
                      <a
                        class="btn btn--primary btn--sm"
                        [href]="link"
                        target="_blank"
                        rel="noopener noreferrer"
                        data-complete-kyc-link
                        >Terminer ma vérification</a
                      >
                    </div>
                  } @else if (c.pendingOperation?.kind === 'ISSUE') {
                    <p class="vx-banner" data-pending>
                      <kp-spinner />
                      <span><strong>Création de votre carte</strong> en cours…</span>
                    </p>
                  } @else if (c.pendingOperation; as op) {
                    <p class="vx-banner" data-pending>
                      <kp-spinner />
                      <span
                        ><strong>{{ opLabel(op.kind) }}</strong> de {{ usd(op.cardAmount) }} en
                        cours…</span
                      >
                    </p>
                  } @else if (c.status === 'PENDING') {
                    <p class="vx-banner" data-pending>
                      <kp-spinner />
                      <span><strong>Création de votre carte</strong> en cours…</span>
                    </p>
                  }
                  @if (c.status === 'FAILED' && c.statusReason) {
                    <p class="alert alert--error" data-failed>
                      {{ sentence(c.statusReason) }} Les sommes prélevées ont été rendues sur votre
                      portefeuille.
                    </p>
                  }
                  @if (c.status === 'FAILED') {
                    <div class="vx-hide">
                      <button
                        type="button"
                        class="btn btn--secondary btn--sm"
                        [disabled]="busyId() === c.id"
                        (click)="hide(c)"
                        data-hide-card
                      >
                        <kp-icon name="trash" [size]="16" /> Retirer de la liste
                      </button>
                    </div>
                  }
                  @if (c.status === 'ACTIVE' && !c.pendingOperation && isZero(c.balance)) {
                    <div class="vx-banner vx-banner--empty" data-empty-card>
                      <kp-icon name="card" [size]="18" />
                      <span>Votre carte est prête : chargez-la pour payer en ligne.</span>
                      <button
                        type="button"
                        class="btn btn--primary btn--sm"
                        (click)="act(c, 'FUND')"
                        data-fund-now
                      >
                        Recharger
                      </button>
                    </div>
                  }
                  @if (c.status === 'FROZEN') {
                    <p class="vx-banner vx-banner--frozen">
                      <kp-icon name="lock" [size]="18" />
                      <span>Carte gelée : aucun paiement n’est possible jusqu’au dégel.</span>
                    </p>
                  }

                  @if (c.status === 'ACTIVE' || c.status === 'FROZEN') {
                    <div class="vx-actions" role="group" aria-label="Actions de la carte">
                      <button
                        type="button"
                        class="vx-action"
                        [disabled]="c.status !== 'ACTIVE' || !!c.pendingOperation"
                        (click)="act(c, 'FUND')"
                      >
                        <span class="vx-action__icon" aria-hidden="true"
                          ><kp-icon name="plus" [size]="20"
                        /></span>
                        Recharger
                      </button>
                      <button
                        type="button"
                        class="vx-action"
                        [disabled]="c.status !== 'ACTIVE' || !!c.pendingOperation"
                        (click)="act(c, 'UNLOAD')"
                      >
                        <span class="vx-action__icon" aria-hidden="true"
                          ><kp-icon name="arrow-down" [size]="20"
                        /></span>
                        Retirer
                      </button>
                      <button
                        type="button"
                        class="vx-action"
                        [disabled]="c.status !== 'ACTIVE'"
                        (click)="act(c, 'REVEAL')"
                      >
                        <span class="vx-action__icon" aria-hidden="true"
                          ><kp-icon name="eye" [size]="20"
                        /></span>
                        Voir le numéro
                      </button>
                      @if (c.status === 'ACTIVE') {
                        <button
                          type="button"
                          class="vx-action"
                          [disabled]="busyId() === c.id"
                          (click)="freeze(c)"
                          data-freeze
                        >
                          <span class="vx-action__icon" aria-hidden="true"
                            ><kp-icon name="lock" [size]="20"
                          /></span>
                          Geler
                        </button>
                      } @else {
                        <button
                          type="button"
                          class="vx-action vx-action--primary"
                          (click)="act(c, 'UNFREEZE')"
                          data-unfreeze
                        >
                          <span class="vx-action__icon" aria-hidden="true"
                            ><kp-icon name="lock" [size]="20"
                          /></span>
                          Dégeler
                        </button>
                      }
                    </div>
                  }

                  <dl class="vx-details">
                    <div>
                      <dt>Titulaire</dt>
                      <dd>{{ c.holderName }}</dd>
                    </div>
                    <div>
                      <dt>Expiration</dt>
                      <dd class="tabular">{{ c.expiry ?? '—' }}</dd>
                    </div>
                    <div>
                      <dt>Devise</dt>
                      <dd>Dollar américain (USD)</dd>
                    </div>
                  </dl>
                </div>
              </section>

              <section class="card vx-moves" aria-labelledby="vx-moves-title">
                <h2 class="vx-section-title" id="vx-moves-title">Derniers mouvements</h2>
                @if (movesLoading()) {
                  <p class="loading"><kp-spinner /> Chargement…</p>
                } @else if (movesError(); as e) {
                  <p class="vx-muted">{{ e }}</p>
                } @else if (moves().length === 0) {
                  <div class="vx-moves__empty" data-no-moves>
                    <span class="vx-moves__empty-icon" aria-hidden="true"
                      ><kp-icon name="list" [size]="22"
                    /></span>
                    <strong>Aucun mouvement pour l’instant</strong>
                    <span class="vx-muted">Vos paiements et recharges s’afficheront ici.</span>
                  </div>
                } @else {
                  <ul class="vx-moves__list" role="list" data-moves>
                    @for (t of moves(); track $index) {
                      <li>
                        <span
                          class="vx-moves__icon"
                          [class.is-credit]="t.type === 'CREDIT'"
                          aria-hidden="true"
                          ><kp-icon
                            [name]="t.type === 'CREDIT' ? 'arrow-down' : 'arrow-up'"
                            [size]="16"
                        /></span>
                        <span class="vx-moves__what">
                          <strong>{{ t.merchant ?? t.description }}</strong>
                          @if (t.date) {
                            <small>{{ t.date | date: 'd MMM y, HH:mm' }}</small>
                          }
                        </span>
                        <span
                          class="vx-moves__amount tabular"
                          [class.is-credit]="t.type === 'CREDIT'"
                          >{{ t.type === 'CREDIT' ? '+' : '−' }} {{ usd(t.amount) }}</span
                        >
                      </li>
                    }
                  </ul>
                }
              </section>
            }
          }
        }
      }
    </div>
  `,
  styles: `
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .vx {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .vx-muted {
      color: var(--text-muted);
      font-size: 13.5px;
    }
    .vx-section-title {
      margin: 0 0 14px;
      font-size: 17px;
      font-weight: 700;
    }

    /* États (fermé, erreur) */
    .vx-state {
      max-width: 520px;
      margin: 24px auto;
      padding: 36px 28px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      text-align: center;
    }
    .vx-state h2 {
      margin: 0;
      font-size: 20px;
    }
    .vx-state p {
      margin: 0 0 6px;
      color: var(--text-muted);
      line-height: 1.55;
    }
    .vx-state__icon {
      width: 64px;
      height: 64px;
      border-radius: 20px;
      display: grid;
      place-items: center;
      color: var(--primary);
      background: var(--primary-soft);
    }
    .vx-state__icon--warn {
      color: var(--warning-text);
      background: var(--warning-bg);
    }
    .vx-state__tag {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--primary);
      background: var(--primary-soft);
      border-radius: var(--radius-pill);
      padding: 3px 10px;
    }

    /* Présentation */
    .vx-hero {
      position: relative;
      overflow: hidden;
      isolation: isolate;
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
      align-items: center;
      gap: 28px;
      padding: 32px 36px;
      border-radius: 22px;
      color: #fff;
      background:
        radial-gradient(circle at 92% 8%, rgba(255, 255, 255, 0.12) 0 22%, transparent 23%),
        radial-gradient(circle at 70% 120%, rgba(47, 109, 240, 0.55) 0 38%, transparent 39%),
        linear-gradient(135deg, #0b1f44 0%, #123a8f 55%, #1d5bd6 100%);
      box-shadow: 0 14px 34px rgba(11, 31, 68, 0.22);
    }
    .vx-hero__text {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
    }
    .vx-hero__eyebrow {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      padding: 4px 10px;
      border-radius: var(--radius-pill);
      background: rgba(255, 255, 255, 0.14);
    }
    .vx-hero__title {
      margin: 0;
      font-size: clamp(22px, 3vw, 30px);
      line-height: 1.2;
      font-weight: 800;
    }
    .vx-hero__lead {
      margin: 0;
      max-width: 460px;
      font-size: 15px;
      line-height: 1.55;
      color: rgba(255, 255, 255, 0.85);
    }
    .vx-hero__note {
      margin: 0;
      display: flex;
      align-items: flex-start;
      gap: 8px;
      max-width: 460px;
      padding: 10px 12px;
      border-radius: 12px;
      font-size: 13.5px;
      line-height: 1.45;
      background: rgba(255, 255, 255, 0.12);
    }
    .vx-hero__note kp-icon {
      flex: none;
      margin-top: 1px;
    }
    .vx-hero__note--error {
      background: rgba(217, 45, 32, 0.28);
    }
    .vx-hero__cta {
      margin-top: 6px;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 46px;
      padding: 0 20px;
      border: 0;
      border-radius: 12px;
      background: #fff;
      color: var(--navy);
      font-weight: 700;
      text-decoration: none;
      cursor: pointer;
    }
    .vx-hero__cta:hover:not(:disabled) {
      background: #eef3fe;
    }
    .vx-hero__cta:disabled {
      opacity: 0.6;
      cursor: default;
    }
    .vx-hero__hint {
      font-size: 12.5px;
      color: rgba(255, 255, 255, 0.75);
    }
    .vx-hero__visual {
      display: flex;
      justify-content: center;
      transform: rotate(-6deg);
    }
    @media (max-width: 860px) {
      .vx-hero {
        grid-template-columns: 1fr;
        padding: 26px 22px;
      }
      .vx-hero__visual {
        transform: none;
      }
    }

    .vx-features {
      margin: 0;
      padding: 0;
      list-style: none;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }
    @media (max-width: 860px) {
      .vx-features {
        grid-template-columns: 1fr;
      }
    }
    .vx-feature {
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13.5px;
      line-height: 1.5;
      color: var(--text-muted);
    }
    .vx-feature strong {
      color: var(--text);
      font-size: 15px;
    }
    .vx-feature__icon {
      width: 42px;
      height: 42px;
      margin-bottom: 4px;
      border-radius: 12px;
      display: grid;
      place-items: center;
      color: var(--primary);
      background: var(--primary-soft);
    }

    .vx-steps {
      padding: 20px 22px;
    }
    .vx-steps__list {
      margin: 0;
      padding: 0;
      list-style: none;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
    }
    @media (max-width: 860px) {
      .vx-steps__list {
        grid-template-columns: 1fr;
      }
    }
    .vx-steps__list li {
      display: flex;
      gap: 12px;
      align-items: flex-start;
    }
    .vx-steps__list li > span:last-child {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .vx-steps__num {
      flex: none;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      font-weight: 800;
      color: #fff;
      background: linear-gradient(135deg, #2f6df0, #1a4fc4);
    }

    /* Choix de la carte */
    .vx-picker {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .vx-pick {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 8px 14px 8px 8px;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      font: inherit;
      color: var(--text);
      cursor: pointer;
    }
    .vx-pick.is-selected {
      border-color: var(--primary);
      background: var(--primary-soft);
    }
    .vx-pick__mini {
      width: 40px;
      height: 26px;
      border-radius: 6px;
      background: linear-gradient(135deg, #0b1f44 0%, #1d5bd6 100%);
    }
    .vx-pick__text {
      display: flex;
      flex-direction: column;
      text-align: left;
      font-size: 12px;
      color: var(--text-muted);
    }
    .vx-pick__text strong {
      font-size: 14px;
      color: var(--text);
    }

    /* Carte choisie */
    .vx-main {
      display: grid;
      grid-template-columns: minmax(0, 400px) minmax(0, 1fr);
      gap: 24px;
      align-items: start;
    }
    @media (max-width: 960px) {
      .vx-main {
        grid-template-columns: 1fr;
      }
    }
    .vx-main__visual {
      display: flex;
      justify-content: center;
      padding: 8px 0;
    }
    .vx-panel {
      padding: 22px 24px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .vx-panel__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .vx-panel__label {
      font-size: 13.5px;
      color: var(--text-muted);
    }
    .vx-panel__balance {
      font-size: 34px;
      font-weight: 800;
      letter-spacing: -0.01em;
      line-height: 1.15;
    }
    .vx-panel__time {
      font-size: 12.5px;
    }
    .vx-banner {
      margin: 10px 0 0;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 12px;
      font-size: 13.5px;
      color: var(--primary-hover);
      background: var(--primary-soft);
    }
    .vx-banner--empty span,
    .vx-banner--action span {
      flex: 1;
    }
    @media (max-width: 520px) {
      .vx-banner--action {
        flex-wrap: wrap;
      }
    }
    .vx-hide {
      margin-top: 12px;
      display: flex;
      justify-content: flex-end;
    }
    .vx-banner--frozen {
      color: var(--warning-text);
      background: var(--warning-bg);
    }
    .vx-actions {
      margin-top: 16px;
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 520px) {
      .vx-actions {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .vx-action {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 14px 6px;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--bg);
      color: var(--text);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition:
        border-color 0.15s,
        transform 0.15s;
    }
    .vx-action:hover:not(:disabled) {
      border-color: var(--primary);
      transform: translateY(-1px);
    }
    .vx-action:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .vx-action__icon {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      color: var(--primary);
      background: var(--surface);
      box-shadow: inset 0 0 0 1px var(--border);
    }
    .vx-action--primary .vx-action__icon {
      color: #fff;
      background: var(--primary);
      box-shadow: none;
    }
    .vx-details {
      margin: 18px 0 0;
      padding-top: 14px;
      border-top: 1px solid var(--divider);
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      font-size: 14px;
    }
    .vx-details dt {
      font-size: 12px;
      color: var(--text-muted);
    }
    .vx-details dd {
      margin: 2px 0 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    /* Mouvements */
    .vx-moves {
      padding: 20px 22px;
    }
    .vx-moves__empty {
      padding: 26px 12px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      text-align: center;
      border: 1px dashed var(--border);
      border-radius: 14px;
    }
    .vx-moves__empty-icon {
      width: 48px;
      height: 48px;
      margin-bottom: 4px;
      border-radius: 14px;
      display: grid;
      place-items: center;
      color: var(--primary);
      background: var(--primary-soft);
    }
    .vx-moves__list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .vx-moves__list li {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 0;
      border-bottom: 1px solid var(--divider);
    }
    .vx-moves__list li:last-child {
      border-bottom: 0;
    }
    .vx-moves__icon {
      flex: none;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      color: var(--text-body);
      background: var(--bg);
    }
    .vx-moves__icon.is-credit {
      color: var(--success-text);
      background: var(--success-bg);
    }
    .vx-moves__what {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .vx-moves__what strong {
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .vx-moves__what small {
      color: var(--text-muted);
    }
    .vx-moves__amount {
      font-weight: 700;
      white-space: nowrap;
    }
    .vx-moves__amount.is-credit {
      color: var(--success-text);
    }
  `,
})
export class SpaceCardsPage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly dialog = inject(Dialog);
  private readonly overlay = inject(Overlay);
  private readonly snackbar = inject(SnackbarService);
  private readonly store = inject(SpaceStore);
  readonly home = this.store.home;

  readonly features = FEATURES;
  readonly steps = STEPS;
  readonly statusLabels = VIRTUAL_CARD_STATUS_LABELS;
  readonly variants = STATUS_VARIANTS;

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
  readonly selected = computed(
    () => this.cards().find((c) => c.id === this.selectedId()) ?? this.cards()[0] ?? null,
  );
  readonly kycOk = computed(() => {
    const v = this.view();
    return !!v && v.kycLevel >= v.requiredKycLevel;
  });

  /** Carte d'exemple de la présentation, au nom du client. */
  readonly demo = computed<VirtualCardDto>(() => ({
    id: 'demo',
    status: 'ACTIVE',
    holderName: this.store.me()?.displayName ?? 'Votre nom',
    brand: 'visa',
    last4: null,
    expiry: null,
    balance: '0',
    currency: 'USD',
    balanceCheckedAt: null,
    statusReason: null,
    createdAt: '',
    activatedAt: null,
    terminatedAt: null,
    pendingOperation: null,
  }));

  /** Refus de l'émetteur sur l'identité, avant la première carte. */
  readonly holderNote = computed(() => {
    const h = this.view()?.holder;
    return h?.status === 'REJECTED'
      ? `Votre identité a été refusée : ${h.rejectionReason ?? 'motif non précisé'}. Corrigez vos informations et réessayez.`
      : null;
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

  /** Vérification d'identité à terminer chez l'émetteur : lien renvoyé au dépôt du dossier. */
  readonly completionLink = computed(() => {
    const h = this.view()?.holder;
    return h?.status === 'PENDING' ? h.completionLink : null;
  });

  isZero(v: string): boolean {
    return Number(v) === 0;
  }

  /** Motif terminé par un point (saisi sans point en console, par exemple). */
  sentence(text: string): string {
    const t = text.trim();
    return /[.!?…]$/.test(t) ? t : `${t}.`;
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
    this.moves.set([]);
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
          ? 'Votre carte est activée : rechargez-la pour l’utiliser.'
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

  /** Carte non créée retirée de la liste (toujours visible dans la console). */
  async hide(card: VirtualCardDto): Promise<void> {
    const ref = this.dialog.open<boolean, ConfirmData>(ConfirmDialog, {
      data: {
        title: 'Retirer cette carte de la liste ?',
        message:
          'Cette carte n’a pas été créée : elle ne sera plus affichée dans « Mes cartes ». Aucune somme n’est concernée.',
        confirmLabel: 'Retirer',
        icon: 'alert',
        tone: 'danger',
        danger: true,
      },
      panelClass: 'kp-dialog-panel',
    });
    if (!(await firstValueFrom(ref.closed))) return;
    this.busyId.set(card.id);
    try {
      await this.api.hideCard(card.id);
      this.snackbar.success('Carte retirée de la liste.');
      if (this.selectedId() === card.id) this.selectedId.set(null);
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
