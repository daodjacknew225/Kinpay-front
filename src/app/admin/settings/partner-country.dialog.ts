import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  DEFAULT_CURRENCY,
  FOREIGN_AMOUNT_DECIMALS,
  MAX_FEE_TIERS,
  formatDateTime,
} from '../../domain';
import type { FeeTierDto, FeeTierType, PartnerCountryDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { ChangesTableComponent } from '../../shared/ui/changes-table.component';
import type { ValueChange } from '../../shared/ui/changes-table.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import {
  decimalError,
  describeTiers,
  displayDecimal,
  fromInput,
  sameDecimal,
  toInput,
} from './settings-values';

type Direction = 'DEPOSIT' | 'WITHDRAWAL';

const DIRECTIONS: { key: Direction; label: string }[] = [
  { key: 'DEPOSIT', label: 'Ajout d’argent (encaissement)' },
  { key: 'WITHDRAWAL', label: 'Envoi vers mobile money (retrait)' },
];

interface TierDraft {
  id: number;
  from: string;
  type: FeeTierType;
  value: string;
}

export interface PartnerCountryData {
  country: PartnerCountryDto;
  /** Pays de la même devise (le cours est commun). */
  sameCurrency: string[];
  /** « Devises et taux : modifier ». */
  canEditRate: boolean;
  /** Marge des cours automatiques (D48) ; null : cours saisis à la main. */
  autoMargin: string | null;
  /** « Frais et limites : modifier ». */
  canEditFees: boolean;
}

/**
 * Console : cours KinPay de la devise d'un pays du mobile money (1 XOF → CDF, achat / vente) et
 * grilles de frais du pays, en devise locale et en montants entiers (D47). Récapitulatif avant
 * d'enregistrer.
 */
@Component({
  selector: 'kp-partner-country-dialog',
  imports: [DialogShellComponent, SpinnerComponent, ChangesTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './rates-fees.dialog.scss',
  template: `
    <kp-dialog-shell
      titleId="partner-country-title"
      [title]="'Cours & frais — ' + country.name"
      [subtitle]="'Mobile money · ' + country.currency + ' · ' + country.dialCode"
      icon="currency"
    >
      @if (reviewing()) {
        <p class="rf__intro">Vérifiez les valeurs avant de les enregistrer.</p>
        <kp-changes-table [changes]="changes()" />
      } @else {
        <section class="rf__section" aria-labelledby="pc-rate-title">
          <h3 class="rf__title" id="pc-rate-title">
            Cours KinPay
            <span class="rf__title-note">· 1 {{ country.currency }} en {{ reference }}</span>
          </h3>
          <div class="tier">
            @for (k of rateKinds; track k.key) {
              <div class="field tier__value">
                <label [for]="'pc-' + k.key" class="field__label">{{ k.label }}</label>
                <div class="tier__input">
                  <input
                    class="input"
                    inputmode="decimal"
                    autocomplete="off"
                    [id]="'pc-' + k.key"
                    [value]="k.key === 'buy' ? buy() : sell()"
                    [disabled]="!rateEditable"
                    [attr.aria-invalid]="errors()['pc-' + k.key] ? true : null"
                    (input)="setRate(k.key, $any($event.target).value)"
                  />
                  <span class="tier__unit">FC</span>
                </div>
                @if (errors()['pc-' + k.key]; as e) {
                  <span class="field__error">{{ e }}</span>
                }
              </div>
            }
          </div>
          @if (data.autoMargin !== null) {
            <p class="alert alert--info">
              Cours automatique : chaque jour, cours du marché ± {{ data.autoMargin }} %. Pour le
              saisir à la main, désactivez les cours automatiques.
            </p>
          }
          <p class="field__hint">
            @if (country.rate; as r) {
              Cours enregistré le {{ date(r.updatedAt) }}.
            } @else {
              Aucun cours : le pays n’est pas proposé aux clients tant qu’il n’est pas saisi.
            }
            Achat : KinPay reçoit des {{ country.currency }} (ajout d’argent) ; vente : KinPay en
            envoie (retrait).
            @if (data.sameCurrency.length) {
              Cours commun avec : {{ data.sameCurrency.join(', ') }}.
            }
          </p>
        </section>

        <section class="rf__section" aria-labelledby="pc-fees-title">
          <h3 class="rf__title" id="pc-fees-title">
            Frais en {{ country.currency }}
            <span class="rf__title-note">· montants entiers, par plages</span>
          </h3>
          <ul class="ops">
            @for (d of directions; track d.key) {
              @let op = d.key;
              <li class="op is-open" [class.is-changed]="isChanged(op)">
                <div class="op__head">
                  <div class="op__info">
                    <span class="op__name">{{ d.label }}</span>
                    <span class="op__summary" [class.op__summary--empty]="!draftOf(op).length">{{
                      summary(op)
                    }}</span>
                  </div>
                </div>
                <div class="tiers">
                  @if (!draftOf(op).length) {
                    <p class="tiers__empty">Aucune plage : sans frais.</p>
                  }
                  @for (tier of draftOf(op); track tier.id; let i = $index) {
                    @let fromId = tierId(op, i, 'from');
                    @let valueId = tierId(op, i, 'value');
                    <div class="tier">
                      <div class="field tier__from">
                        <label [for]="fromId" class="field__label">À partir de</label>
                        <div class="tier__input">
                          <input
                            class="input"
                            inputmode="numeric"
                            autocomplete="off"
                            [id]="fromId"
                            [value]="i === 0 ? '0' : tier.from"
                            [disabled]="i === 0 || !data.canEditFees"
                            [attr.aria-invalid]="errors()[fromId] ? true : null"
                            (input)="setTier(op, i, 'from', $any($event.target).value)"
                          />
                          <span class="tier__unit">{{ country.currency }}</span>
                        </div>
                        @if (errors()[fromId]; as e) {
                          <span class="field__error">{{ e }}</span>
                        }
                      </div>
                      <div class="field tier__type">
                        <label [for]="tierId(op, i, 'type')" class="field__label">Type</label>
                        <select
                          class="select"
                          [id]="tierId(op, i, 'type')"
                          [disabled]="!data.canEditFees"
                          (change)="setTier(op, i, 'type', $any($event.target).value)"
                        >
                          <option value="FIXED" [selected]="tier.type === 'FIXED'">
                            Montant fixe
                          </option>
                          <option value="PERCENT" [selected]="tier.type === 'PERCENT'">
                            Pourcentage
                          </option>
                        </select>
                      </div>
                      <div class="field tier__value">
                        <label [for]="valueId" class="field__label">Frais</label>
                        <div class="tier__input">
                          <input
                            class="input"
                            inputmode="decimal"
                            autocomplete="off"
                            [id]="valueId"
                            [value]="tier.value"
                            [disabled]="!data.canEditFees"
                            [attr.aria-invalid]="errors()[valueId] ? true : null"
                            (input)="setTier(op, i, 'value', $any($event.target).value)"
                          />
                          <span class="tier__unit">{{
                            tier.type === 'PERCENT' ? '%' : country.currency
                          }}</span>
                        </div>
                        @if (errors()[valueId]; as e) {
                          <span class="field__error">{{ e }}</span>
                        }
                      </div>
                      @if (data.canEditFees) {
                        <button
                          type="button"
                          class="tier__remove"
                          [attr.aria-label]="'Supprimer la plage ' + (i + 1) + ' — ' + d.label"
                          (click)="removeTier(op, i)"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              d="M6 6l12 12M18 6L6 18"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                            />
                          </svg>
                        </button>
                      }
                    </div>
                  }
                  @if (data.canEditFees && draftOf(op).length < maxTiers) {
                    <button type="button" class="link-button tiers__add" (click)="addTier(op)">
                      + Ajouter une plage
                    </button>
                  }
                </div>
              </li>
            }
          </ul>
          <p class="field__hint">
            Frais calculés sur le montant payé ou envoyé, en {{ country.currency }}, puis convertis
            au cours KinPay. Sans plage, l’opération est sans frais.
          </p>
        </section>
      }

      <ng-container ngProjectAs="[dialogFooter]">
        @if (reviewing()) {
          <button
            type="button"
            class="btn btn--secondary"
            [disabled]="saving()"
            (click)="reviewing.set(false)"
          >
            Retour
          </button>
          <button
            type="button"
            class="btn btn--primary"
            [disabled]="saving()"
            [attr.aria-busy]="saving() || null"
            (click)="save()"
          >
            @if (saving()) {
              <kp-spinner />
            }
            {{ saving() ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
        } @else {
          <button type="button" class="btn btn--secondary" (click)="ref.close()">
            {{ editable ? 'Annuler' : 'Fermer' }}
          </button>
          @if (editable) {
            <button
              type="button"
              class="btn btn--primary"
              [disabled]="changes().length === 0"
              (click)="review()"
            >
              Enregistrer
            </button>
          }
        }
      </ng-container>
    </kp-dialog-shell>
  `,
})
export class PartnerCountryDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<PartnerCountryData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly country = this.data.country;
  readonly reference = DEFAULT_CURRENCY;
  /** Cours automatiques : le cours se lit, il ne se saisit pas. */
  readonly rateEditable = this.data.canEditRate && this.data.autoMargin === null;
  readonly editable = this.rateEditable || this.data.canEditFees;
  readonly maxTiers = MAX_FEE_TIERS;
  readonly directions = DIRECTIONS;
  readonly rateKinds = [
    { key: 'buy' as const, label: 'Achat' },
    { key: 'sell' as const, label: 'Vente' },
  ];

  private nextId = 1;
  readonly buy = signal(toInput(this.country.rate?.buy ?? null));
  readonly sell = signal(toInput(this.country.rate?.sell ?? null));
  readonly tierDraft = signal<Record<Direction, TierDraft[]>>({
    DEPOSIT: this.draftFrom(this.country.fees.DEPOSIT?.tiers ?? []),
    WITHDRAWAL: this.draftFrom(this.country.fees.WITHDRAWAL?.tiers ?? []),
  });
  readonly reviewing = signal(false);
  readonly saving = signal(false);

  readonly rateChanged = computed(
    () =>
      !sameDecimal(this.country.rate?.buy ?? null, fromInput(this.buy())) ||
      !sameDecimal(this.country.rate?.sell ?? null, fromInput(this.sell())),
  );

  readonly errors = computed<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    if (this.rateChanged()) {
      const buy = decimalError(this.buy(), 'rate', true);
      const sell = decimalError(this.sell(), 'rate', true);
      if (buy) out['pc-buy'] = buy;
      if (sell) out['pc-sell'] = sell;
      if (!buy && !sell && Number(fromInput(this.buy())) > Number(fromInput(this.sell()))) {
        out['pc-sell'] = 'La vente doit être au moins égale à l’achat.';
      }
    }
    for (const { key: op } of DIRECTIONS) {
      const tiers = this.draftOf(op);
      tiers.forEach((tier, i) => {
        if (i > 0) {
          const fromId = this.tierId(op, i, 'from');
          const e = decimalError(tier.from, 'amount', true, FOREIGN_AMOUNT_DECIMALS);
          const previous = i === 1 ? '0' : fromInput(tiers[i - 1]!.from);
          if (e) out[fromId] = e;
          else if (previous !== null && Number(fromInput(tier.from)) <= Number(previous)) {
            out[fromId] = 'Doit être supérieur au seuil précédent.';
          }
        }
        const kind = tier.type === 'PERCENT' ? 'percent' : 'amount';
        const e = decimalError(tier.value, kind, true, FOREIGN_AMOUNT_DECIMALS);
        if (e) out[this.tierId(op, i, 'value')] = e;
      });
    }
    return out;
  });

  readonly changedFees = computed(() =>
    DIRECTIONS.map(({ key }) => key).filter((op) => this.isChanged(op)),
  );

  readonly changes = computed<ValueChange[]>(() => {
    const list: ValueChange[] = [];
    if (this.rateChanged()) {
      const section = `Cours KinPay (1 ${this.country.currency} → ${this.reference})`;
      for (const k of this.rateKinds) {
        list.push({
          section,
          label: k.label,
          before: displayDecimal(this.country.rate?.[k.key] ?? null, 'rate'),
          after: displayDecimal(fromInput(k.key === 'buy' ? this.buy() : this.sell()), 'rate'),
        });
      }
    }
    for (const op of this.changedFees()) {
      list.push({
        section: `Frais en ${this.country.currency}`,
        label: DIRECTIONS.find((d) => d.key === op)!.label,
        before: this.describe(this.country.fees[op]?.tiers ?? []),
        after: this.describe(this.tiersOf(op)),
      });
    }
    return list;
  });

  date(value: string): string {
    return formatDateTime(value);
  }

  setRate(kind: 'buy' | 'sell', value: string): void {
    (kind === 'buy' ? this.buy : this.sell).set(value);
  }

  draftOf(op: Direction): TierDraft[] {
    return this.tierDraft()[op];
  }

  /** Plages saisies, pour l'API (la première commence toujours à 0). */
  tiersOf(op: Direction): FeeTierDto[] {
    return this.draftOf(op).map((t, i) => ({
      from: i === 0 ? '0' : (fromInput(t.from) ?? ''),
      type: t.type,
      value: fromInput(t.value) ?? '',
    }));
  }

  isChanged(op: Direction): boolean {
    const before = this.country.fees[op]?.tiers ?? [];
    const after = this.tiersOf(op);
    return (
      before.length !== after.length ||
      before.some(
        (t, i) =>
          t.type !== after[i]!.type ||
          !sameDecimal(t.from, after[i]!.from || null) ||
          !sameDecimal(t.value, after[i]!.value || null),
      )
    );
  }

  summary(op: Direction): string {
    return this.draftOf(op).length ? this.describe(this.tiersOf(op)) : 'Sans frais';
  }

  tierId(op: Direction, index: number, field: 'from' | 'type' | 'value'): string {
    return `pc-tier-${op}-${index}-${field}`;
  }

  setTier(op: Direction, index: number, field: 'from' | 'type' | 'value', value: string): void {
    this.tierDraft.update((d) => ({
      ...d,
      [op]: d[op].map((t, i) =>
        i === index ? { ...t, [field]: field === 'type' ? (value as FeeTierType) : value } : t,
      ),
    }));
  }

  addTier(op: Direction): void {
    const tiers = this.draftOf(op);
    this.tierDraft.update((d) => ({
      ...d,
      [op]: [
        ...tiers,
        {
          id: this.nextId++,
          from: tiers.length ? '' : '0',
          type: tiers.at(-1)?.type ?? 'PERCENT',
          value: '',
        },
      ],
    }));
  }

  removeTier(op: Direction, index: number): void {
    this.tierDraft.update((d) => ({
      ...d,
      [op]: d[op].filter((_, i) => i !== index).map((t, i) => (i === 0 ? { ...t, from: '0' } : t)),
    }));
  }

  review(): void {
    if (Object.keys(this.errors()).length) {
      this.snackbar.error('Corrigez les valeurs signalées en rouge.');
      return;
    }
    if (this.changes().length > 0) this.reviewing.set(true);
  }

  async save(): Promise<void> {
    this.saving.set(true);
    try {
      if (this.rateChanged()) {
        await this.api.setPartnerCurrencyRate(this.country.currency, {
          buy: fromInput(this.buy())!,
          sell: fromInput(this.sell())!,
        });
      }
      for (const op of this.changedFees()) {
        await this.api.updatePartnerCountryFees(this.country.code, {
          direction: op,
          tiers: this.tiersOf(op),
        });
      }
      this.ref.close(`${this.country.name} : modifications enregistrées.`);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
      this.reviewing.set(false);
    } finally {
      this.saving.set(false);
    }
  }

  private describe(tiers: FeeTierDto[]): string {
    return describeTiers(tiers, this.country.currency, FOREIGN_AMOUNT_DECIMALS);
  }

  private draftFrom(tiers: FeeTierDto[]): TierDraft[] {
    return tiers.map((t) => ({
      id: this.nextId++,
      from: toInput(t.from),
      type: t.type,
      value: toInput(t.value),
    }));
  }
}
