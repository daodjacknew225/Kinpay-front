import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { VIRTUAL_CARD_STATUS_LABELS, formatMoney } from '../../domain';
import type { VirtualCardDto } from '../../domain';

/** « 4865 5333 0000 3351 » : numéro groupé par 4 chiffres. */
export function groupCardNumber(n: string): string {
  return n.replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ');
}

/** Expiration « 04/2029 » → « 04/29 », comme sur une carte. */
export function shortExpiry(e: string | null): string {
  if (!e) return '••/••';
  const m = /^(\d{2})\/?(\d{2})?(\d{2})$/.exec(e.trim());
  return m ? `${m[1]}/${m[3]}` : e;
}

/**
 * Visuel d'une carte virtuelle (D51) : réseau, quatre derniers chiffres, titulaire, expiration et
 * solde ; jamais le numéro complet (affiché seulement dans la fenêtre « Voir le numéro »).
 */
@Component({
  selector: 'kp-virtual-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="vc"
      [class.is-frozen]="card().status === 'FROZEN'"
      [class.is-off]="off()"
      role="img"
      [attr.aria-label]="ariaLabel()"
    >
      <div class="vc__top">
        <span class="vc__brand-name">KinPay</span>
        @if (!hideBalance()) {
          <span class="vc__balance">
            <small>Solde</small>
            <strong class="tabular">{{ balance() }}</strong>
          </span>
        }
      </div>
      <span class="vc__middle" aria-hidden="true">
        <span class="vc__chip"></span>
        <svg class="vc__contactless" width="22" height="22" viewBox="0 0 24 24" fill="none">
          <path
            d="M8.5 7.5a6.5 6.5 0 0 1 0 9M12 5a10 10 0 0 1 0 14M15.5 2.5a13.5 13.5 0 0 1 0 19"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </span>
      <span class="vc__number tabular" aria-hidden="true"
        >•••• •••• •••• {{ card().last4 ?? '••••' }}</span
      >
      <div class="vc__bottom">
        <span class="vc__holder">
          <small>Titulaire</small>
          {{ card().holderName }}
        </span>
        <span class="vc__expiry">
          <small>Expire</small>
          <span class="tabular">{{ expiry() }}</span>
        </span>
        <span class="vc__network" aria-hidden="true">{{ network() }}</span>
      </div>
      @if (card().status !== 'ACTIVE') {
        <span class="vc__status" data-status>{{ statusLabel() }}</span>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      max-width: 380px;
    }
    .vc {
      position: relative;
      aspect-ratio: 1.586;
      padding: 20px 22px;
      border-radius: 18px;
      color: #fff;
      background:
        radial-gradient(circle at 85% 15%, rgba(255, 255, 255, 0.18) 0 18%, transparent 19%),
        radial-gradient(circle at 100% 100%, rgba(44, 106, 230, 0.9) 0 35%, transparent 36%),
        linear-gradient(135deg, #0b1f44 0%, #1d5bd6 100%);
      box-shadow: 0 18px 40px rgba(11, 31, 68, 0.28);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
    }
    .vc.is-frozen {
      filter: grayscale(0.7);
    }
    .vc.is-off {
      filter: grayscale(1);
      opacity: 0.7;
    }
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    small {
      display: block;
      font-size: 10px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      opacity: 0.75;
    }
    .vc__top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }
    .vc__brand-name {
      font-weight: 800;
      font-size: 17px;
      letter-spacing: 0.02em;
    }
    .vc__balance {
      text-align: right;
      font-size: 18px;
    }
    .vc__middle {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .vc__contactless {
      opacity: 0.8;
    }
    .vc__chip {
      width: 42px;
      height: 32px;
      border-radius: 7px;
      background: linear-gradient(135deg, #f6d58e, #c99a3c);
    }
    .vc__number {
      font-size: clamp(16px, 4.6vw, 21px);
      letter-spacing: 0.08em;
      white-space: nowrap;
    }
    .vc__bottom {
      display: flex;
      align-items: flex-end;
      gap: 18px;
      font-size: 13.5px;
      font-weight: 600;
    }
    .vc__holder {
      flex: 1;
      min-width: 0;
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .vc__network {
      font-size: 22px;
      font-weight: 900;
      font-style: italic;
      letter-spacing: -0.02em;
    }
    .vc__status {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      padding: 6px 14px;
      border-radius: 999px;
      background: rgba(11, 31, 68, 0.82);
      font-size: 13px;
      font-weight: 700;
      white-space: nowrap;
    }
  `,
})
export class VirtualCardComponent {
  readonly card = input.required<VirtualCardDto>();
  /** Carte d'exemple (présentation) : pas de solde affiché. */
  readonly hideBalance = input(false);

  readonly off = computed(() => ['TERMINATED', 'FAILED'].includes(this.card().status));
  readonly balance = computed(() => formatMoney(this.card().balance, 'USD', '$', 2));
  readonly expiry = computed(() => shortExpiry(this.card().expiry));
  readonly network = computed(() => (this.card().brand ?? 'visa').toUpperCase());
  readonly statusLabel = computed(() => VIRTUAL_CARD_STATUS_LABELS[this.card().status]);
  readonly ariaLabel = computed(() => {
    const c = this.card();
    const end = c.last4 ? `se terminant par ${c.last4}` : 'en cours de création';
    return `Carte virtuelle ${this.network()} ${end}, solde ${this.balance()}, ${this.statusLabel()}`;
  });
}
