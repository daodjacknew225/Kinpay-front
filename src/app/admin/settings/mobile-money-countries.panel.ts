import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FOREIGN_AMOUNT_DECIMALS, formatNumber } from '../../domain';
import type { PartnerCountryDto } from '../../domain';
import { BadgeComponent } from '../../shared/ui/badge.component';
import type { BadgeVariant } from '../../shared/ui/badge.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { CountryBadgeComponent } from '../../space/client/payment-method.ui';
import { describeTiers } from './settings-values';

export interface CountryToggle {
  country: PartnerCountryDto;
  event: Event;
}

type CountryFilter = 'ALL' | 'OPEN' | 'TODO' | 'OFF';

/**
 * Pays du mobile money (D47) dans « Devises » : une carte par pays avec son drapeau, ses réseaux,
 * le cours KinPay de sa devise, ses frais, son état et l'interrupteur « Pays actif ». Filtres par
 * état. Les données, l'activation et la fenêtre « Cours & frais » restent dans la page.
 */
@Component({
  selector: 'kp-mobile-money-countries',
  imports: [BadgeComponent, IconComponent, CountryBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card mmc" aria-labelledby="section-countries">
      <div class="mmc__head">
        <span class="mmc__icon" aria-hidden="true"><kp-icon name="phone" [size]="24" /></span>
        <div>
          <h2 class="mmc__title" id="section-countries">Pays du mobile money</h2>
          <p class="mmc__summary" aria-live="polite">{{ summary() }}</p>
        </div>
      </div>

      <div class="mmc__filters" role="group" aria-label="Filtrer les pays">
        @for (f of filters(); track f.key) {
          <button
            type="button"
            class="mmc__filter"
            [class.is-active]="filter() === f.key"
            [attr.aria-pressed]="filter() === f.key"
            [disabled]="f.count === 0 && f.key !== 'ALL'"
            (click)="filter.set(f.key)"
          >
            {{ f.label }} <span class="mmc__count">{{ f.count }}</span>
          </button>
        }
      </div>

      <ul class="mmc__grid" role="list">
        @for (c of visible(); track c.code) {
          @let st = state(c);
          <li
            class="mmc__card"
            [class.is-on]="c.available"
            [class.is-todo]="c.isActive && !c.available"
            [class.is-off]="!c.isActive"
          >
            <div class="mmc__top">
              <kp-country-badge [code]="c.code" [size]="40" />
              <div class="mmc__id">
                <strong class="mmc__name">{{ c.name }}</strong>
                <span class="mmc__meta">{{ c.currency }} · {{ c.dialCode }}</span>
              </div>
              @if (!c.home) {
                <label class="switch switch--inline" [class.is-locked]="!canEdit()">
                  <input
                    type="checkbox"
                    role="switch"
                    class="switch__input"
                    [checked]="c.isActive"
                    [disabled]="!canEdit() || toggling() === c.code"
                    [attr.aria-label]="'Pays ' + c.name + ' actif'"
                    (change)="toggled.emit({ country: c, event: $event })"
                  />
                  <span class="switch__track" aria-hidden="true">
                    <span class="switch__thumb"></span>
                  </span>
                </label>
              }
            </div>

            <ul class="mmc__networks" [attr.aria-label]="'Réseaux — ' + c.name">
              @for (n of c.networks; track n.name) {
                <li>{{ n.name }}</li>
              }
            </ul>

            <dl class="mmc__facts">
              <div>
                <dt>Cours KinPay</dt>
                <dd class="tabular" [class.is-missing]="!c.home && !c.rate">{{ rate(c) }}</dd>
              </div>
              <div>
                <dt>Frais d’ajout</dt>
                <dd>{{ fees(c, 'DEPOSIT') }}</dd>
              </div>
              <div>
                <dt>Frais d’envoi</dt>
                <dd>{{ fees(c, 'WITHDRAWAL') }}</dd>
              </div>
            </dl>

            <div class="mmc__foot">
              <kp-badge [variant]="st.variant">{{ st.label }}</kp-badge>
              @if (!c.home) {
                <button
                  type="button"
                  class="btn btn--secondary btn--sm"
                  [attr.aria-label]="'Cours et frais — ' + c.name"
                  (click)="edit.emit(c)"
                >
                  <kp-icon name="pencil" [size]="14" /> Cours &amp; frais
                </button>
              }
            </div>
          </li>
        } @empty {
          <li class="mmc__empty">Aucun pays dans ce filtre.</li>
        }
      </ul>

      <p class="mmc__note">
        <kp-icon name="alert" [size]="16" />
        <span
          >Un pays est proposé aux clients s’il est actif et que le cours de sa devise est saisi. La
          RD Congo est toujours proposée, avec la grille « Mobile money » en francs. Le cours est
          commun aux pays d’une même devise.</span
        >
      </p>
    </section>
  `,
  styles: `
    .mmc {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .mmc__head {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .mmc__icon {
      flex: none;
      width: 48px;
      height: 48px;
      border-radius: 14px;
      display: grid;
      place-items: center;
      color: #fff;
      background: linear-gradient(135deg, #2c6ae6 0%, #1b46a8 100%);
    }
    .mmc__title {
      margin: 0;
      font-size: 18px;
    }
    .mmc__summary {
      margin: 4px 0 0;
      color: var(--text-muted);
      font-size: 13.5px;
    }
    .mmc__filters {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .mmc__filter {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 36px;
      padding: 0 14px;
      border: 1.5px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-size: 13.5px;
      cursor: pointer;
    }
    .mmc__filter:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .mmc__filter.is-active {
      border-color: #2c6ae6;
      background: rgba(44, 106, 230, 0.08);
      color: #1b46a8;
      font-weight: 600;
    }
    .mmc__count {
      min-width: 22px;
      padding: 1px 7px;
      border-radius: 999px;
      background: rgba(11, 31, 68, 0.07);
      font-size: 12px;
      text-align: center;
    }
    .mmc__grid {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 12px;
    }
    .mmc__card {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 14px;
      border: 1.5px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      transition:
        border-color 0.15s,
        box-shadow 0.15s;
    }
    .mmc__card.is-on {
      border-color: #1e9e5a;
      box-shadow: 0 6px 18px rgba(30, 158, 90, 0.1);
    }
    .mmc__card.is-todo {
      border-color: #e0a100;
      border-style: dashed;
    }
    .mmc__card.is-off {
      background: var(--bg);
    }
    .mmc__card.is-off .mmc__id,
    .mmc__card.is-off .mmc__facts,
    .mmc__card.is-off kp-country-badge {
      opacity: 0.6;
    }
    .mmc__top {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .mmc__id {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .mmc__name {
      font-size: 15px;
    }
    .mmc__meta {
      color: var(--text-muted);
      font-size: 12.5px;
    }
    .mmc__networks {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .mmc__networks li {
      padding: 2px 9px;
      border-radius: 999px;
      background: rgba(44, 106, 230, 0.08);
      color: #1b46a8;
      font-size: 12px;
      font-weight: 600;
    }
    .mmc__facts {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }
    .mmc__facts div {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
    }
    .mmc__facts dt {
      flex: none;
      color: var(--text-muted);
    }
    .mmc__facts dd {
      margin: 0;
      text-align: right;
    }
    .mmc__facts dd.is-missing {
      color: #a36a00;
      font-weight: 600;
    }
    .mmc__foot {
      margin-top: auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .mmc__empty {
      grid-column: 1 / -1;
      color: var(--text-muted);
      font-size: 14px;
    }
    .mmc__note {
      display: flex;
      gap: 8px;
      margin: 0;
      color: var(--text-muted);
      font-size: 13px;
    }
    .mmc__note kp-icon {
      flex: none;
      margin-top: 1px;
    }
  `,
})
export class MobileMoneyCountriesPanelComponent {
  readonly countries = input.required<readonly PartnerCountryDto[]>();
  readonly canEdit = input(false);
  readonly toggling = input<string | null>(null);
  readonly toggled = output<CountryToggle>();
  readonly edit = output<PartnerCountryDto>();

  readonly filter = signal<CountryFilter>('ALL');

  readonly summary = computed(() => {
    const list = this.countries();
    const open = list.filter((c) => c.available).length;
    return `${list.length} pays · ${open === 1 ? '1 proposé' : `${open} proposés`} aux clients`;
  });

  readonly filters = computed(() => {
    const list = this.countries();
    const count = (f: CountryFilter) => list.filter((c) => this.matches(c, f)).length;
    return [
      { key: 'ALL' as const, label: 'Tous', count: list.length },
      { key: 'OPEN' as const, label: 'Proposés', count: count('OPEN') },
      { key: 'TODO' as const, label: 'Cours à saisir', count: count('TODO') },
      { key: 'OFF' as const, label: 'Désactivés', count: count('OFF') },
    ];
  });

  readonly visible = computed(() => this.countries().filter((c) => this.matches(c, this.filter())));

  private matches(c: PartnerCountryDto, f: CountryFilter): boolean {
    if (f === 'OPEN') return c.available;
    if (f === 'TODO') return c.isActive && !c.available;
    if (f === 'OFF') return !c.isActive;
    return true;
  }

  state(c: PartnerCountryDto): { label: string; variant: BadgeVariant } {
    if (c.available) return { label: 'Proposé', variant: 'success' };
    if (!c.isActive) return { label: 'Désactivé', variant: 'neutral' };
    return { label: 'Cours à saisir', variant: 'warning' };
  }

  /** « 1 XOF = 4,5 FC » ; achat / vente s'ils diffèrent. */
  rate(c: PartnerCountryDto): string {
    if (c.home) return 'Devise de référence';
    if (!c.rate) return 'À saisir';
    const buy = formatNumber(Number(c.rate.buy), 8);
    const sell = formatNumber(Number(c.rate.sell), 8);
    return `1 ${c.currency} = ${buy === sell ? buy : `${buy} / ${sell}`} FC`;
  }

  fees(c: PartnerCountryDto, direction: 'DEPOSIT' | 'WITHDRAWAL'): string {
    if (c.home) return 'Grille « Mobile money » (CDF)';
    const tiers = c.fees[direction]?.tiers ?? [];
    return tiers.length ? describeTiers(tiers, c.currency, FOREIGN_AMOUNT_DECIMALS) : 'Sans frais';
  }
}
