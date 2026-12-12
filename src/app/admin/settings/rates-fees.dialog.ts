import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  DEFAULT_CURRENCY,
  EDITABLE_FEE_PAYERS,
  FEE_OPERATIONS,
  FEE_OPERATION_LABELS,
  FEE_PAYER_LABELS,
  MAX_FEE_TIERS,
  RATE_SOURCE_LABELS,
  formatDateTime,
} from '../../domain';
import type {
  CurrencyDetailDto,
  CurrencyDto,
  FeeDto,
  FeeOperation,
  FeePayer,
  FeeTierDto,
  FeeTierType,
  MarketRateDto,
} from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { ChangesTableComponent } from '../../shared/ui/changes-table.component';
import type { ValueChange } from '../../shared/ui/changes-table.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import {
  decimalError,
  describeTiers,
  displayDecimal,
  fromInput,
  sameDecimal,
  toInput,
} from './settings-values';
import { SnackbarService } from '../../shared/ui/snackbar.service';

/** Plage en cours de saisie (texte des cases). */
interface TierDraft {
  id: number;
  from: string;
  type: FeeTierType;
  value: string;
}

/** Mêmes plages (seuil, type, valeur) ? « 500 » = « 500.00 ». */
function sameTierList(a: FeeTierDto[], b: FeeTierDto[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (t, i) =>
        t.type === b[i]!.type &&
        sameDecimal(t.from, b[i]!.from || null) &&
        sameDecimal(t.value, b[i]!.value || null),
    )
  );
}

export interface RatesFeesData {
  currency: CurrencyDto;
  /** « Devises et taux : modifier ». */
  canEditRate: boolean;
  /** « Frais et limites : modifier ». */
  canEditFees: boolean;
  /** Marge des cours automatiques (D48), s'ils sont activés. */
  autoMargin?: string | null;
}

/**
 * Fenêtre « Taux & Frais » d'une devise (D28) : taux 1 XXX → CDF repris du marché (ExchangeRate-API,
 * bouton « Utiliser ce taux », sans saisie manuelle), historique, et frais par plages pour chacune
 * des 8 opérations (D29 : à partir d'un seuil, % ou montant fixe).
 * Récapitulatif avant → après avant d'enregistrer.
 */
@Component({
  selector: 'kp-rates-fees-dialog',
  imports: [DialogShellComponent, SpinnerComponent, ChangesTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './rates-fees.dialog.scss',
  template: `
    <kp-dialog-shell
      titleId="rates-fees-title"
      [title]="'Taux & Frais — ' + currency.code"
      [subtitle]="
        currency.name +
        (currency.isDefault ? ' · devise de référence' : ' · taux exprimé en ' + reference)
      "
      icon="currency"
    >
      @if (!detail()) {
        <p class="loading loading--block"><kp-spinner [size]="22" /> Chargement…</p>
      } @else if (reviewing()) {
        <p class="rf__intro">Vérifiez les valeurs avant de les enregistrer.</p>
        <kp-changes-table [changes]="changes()" />
      } @else {
        <!-- Taux de change -->
        <section class="rf__section" aria-labelledby="rf-rate-title">
          <h3 class="rf__title" id="rf-rate-title">Taux de change</h3>
          @if (detail()!.isReference) {
            <p class="alert alert--info">
              {{ currency.code }} est la devise de référence : les taux des autres devises sont
              exprimés en {{ currency.code }}.
            </p>
          } @else {
            @if (data.autoMargin) {
              <p class="alert alert--info">
                Cours automatique : chaque jour, cours du marché ± {{ data.autoMargin }} %. Un taux
                enregistré ici sera remplacé à la prochaine mise à jour.
              </p>
            }
            <div class="market" aria-live="polite">
              <div class="market__main">
                <span class="market__label">Taux du marché</span>
                @if (marketLoading()) {
                  <span class="market__value market__value--muted">
                    <kp-spinner [size]="16" /> Récupération…
                  </span>
                } @else if (market(); as m) {
                  <span class="market__value"
                    >1 {{ m.base }} = {{ show(m.rate) }} {{ m.quote }}</span
                  >
                } @else {
                  <span class="market__value market__value--muted">{{ marketError() }}</span>
                  <button type="button" class="link-button" (click)="loadMarket()">
                    Réessayer
                  </button>
                }
              </div>
              @if (data.canEditRate && market()) {
                @if (fromMarket()) {
                  <button type="button" class="btn btn--secondary btn--sm" (click)="undoMarket()">
                    Annuler
                  </button>
                } @else {
                  <button type="button" class="btn btn--primary btn--sm" (click)="useMarket()">
                    Utiliser ce taux
                  </button>
                }
              }
            </div>

            <div class="rate-summary">
              <div class="rate-summary__item">
                <span class="rate-summary__label">Taux enregistré</span>
                @if (currentRate(); as r) {
                  <span class="rate-summary__value">{{ rateText(r.buy, r.sell) }}</span>
                  <span class="rate-summary__meta">
                    le {{ formatDateTime(r.createdAt) }}
                    @if (r.createdBy) {
                      par {{ r.createdBy }}
                    }
                    · {{ sourceLabels[r.source] }}
                  </span>
                } @else {
                  <span class="rate-summary__value rate-summary__value--muted">Aucun taux</span>
                }
              </div>
              @if (rateChanged()) {
                <div class="rate-summary__item rate-summary__item--pending" role="status">
                  <span class="rate-summary__label">Nouveau taux à enregistrer</span>
                  <span class="rate-summary__value">{{ rateText(buy(), sell()) }}</span>
                  <span class="rate-summary__meta">taux du marché</span>
                </div>
              }
            </div>
            @if (history().length > 1) {
              <details class="rf__history">
                <summary>Historique ({{ history().length }} dernières valeurs)</summary>
                <table class="table table--compact">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col" class="num">Achat</th>
                      <th scope="col" class="num">Vente</th>
                      <th scope="col">Source</th>
                      <th scope="col">Par</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (h of history(); track h.createdAt) {
                      <tr>
                        <td class="nowrap">{{ formatDateTime(h.createdAt) }}</td>
                        <td class="num tabular">{{ show(h.buy) }}</td>
                        <td class="num tabular">{{ show(h.sell) }}</td>
                        <td>{{ h.source === 'API' ? 'Marché' : 'Manuelle' }}</td>
                        <td>{{ h.createdBy ?? '—' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </details>
            }
          }
        </section>

        <!-- Frais par plages (D29) -->
        @if (fees(); as list) {
          <section class="rf__section" aria-labelledby="rf-fees-title">
            <h3 class="rf__title" id="rf-fees-title">
              Frais en {{ currency.code }}
              <span class="rf__title-note">· par plages de montant</span>
            </h3>
            <ul class="ops">
              @for (fee of list; track fee.operation) {
                @let op = fee.operation;
                @let open = isOpen(op);
                <li class="op" [class.is-open]="open" [class.is-changed]="isChanged(op)">
                  <div class="op__head">
                    <div class="op__info">
                      <span class="op__name">{{ operationLabels[op] }}</span>
                      <span class="op__summary" [class.op__summary--empty]="!draftOf(op).length">{{
                        summary(op)
                      }}</span>
                    </div>
                    @if (payerChoices(op); as choices) {
                      <label class="op__payer op__payer--edit">
                        Payé par
                        <select
                          class="select select--sm"
                          [disabled]="!data.canEditFees"
                          [attr.aria-label]="'Qui paie les frais — ' + operationLabels[op]"
                          (change)="setPayer(op, $any($event.target).value)"
                        >
                          @for (p of choices; track p) {
                            <option [value]="p" [selected]="payerOf(fee) === p">
                              {{ payerLabels[p] }}
                            </option>
                          }
                        </select>
                      </label>
                    } @else {
                      <span class="op__payer">Payé par {{ payerLabels[fee.payer] }}</span>
                    }
                    <button
                      type="button"
                      class="btn btn--secondary btn--sm op__toggle"
                      [attr.aria-expanded]="open"
                      [attr.aria-controls]="'tiers-' + op"
                      [attr.aria-label]="toggleLabel(op) + ' — ' + operationLabels[op]"
                      (click)="toggle(op)"
                    >
                      {{ toggleLabel(op) }}
                    </button>
                  </div>
                  @if (open) {
                    <div class="tiers" [id]="'tiers-' + op">
                      @if (!draftOf(op).length) {
                        <p class="tiers__empty">Aucune plage : frais à définir.</p>
                      }
                      @for (tier of draftOf(op); track tier.id; let i = $index, last = $last) {
                        @let fromId = tierId(op, i, 'from');
                        @let typeId = tierId(op, i, 'type');
                        @let valueId = tierId(op, i, 'value');
                        <div class="tier">
                          <div class="field tier__from">
                            <label [for]="fromId" class="field__label">À partir de</label>
                            <div class="tier__input">
                              <input
                                class="input"
                                inputmode="decimal"
                                autocomplete="off"
                                [id]="fromId"
                                [value]="i === 0 ? '0' : tier.from"
                                [disabled]="i === 0 || !data.canEditFees"
                                [attr.aria-invalid]="errors()[fromId] ? true : null"
                                [attr.aria-describedby]="fromId + '-hint'"
                                (input)="setTier(op, i, 'from', $any($event.target).value)"
                              />
                              <span class="tier__unit">{{ currency.symbol }}</span>
                            </div>
                            <span class="field__hint" [id]="fromId + '-hint'">{{
                              last ? 'et plus' : 'jusqu’à ' + nextBound(op, i)
                            }}</span>
                            @if (errors()[fromId]; as e) {
                              <span class="field__error">{{ e }}</span>
                            }
                          </div>
                          <div class="field tier__type">
                            <label [for]="typeId" class="field__label">Type</label>
                            <select
                              class="select"
                              [id]="typeId"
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
                                [attr.aria-describedby]="
                                  errors()[valueId] ? valueId + '-error' : null
                                "
                                (input)="setTier(op, i, 'value', $any($event.target).value)"
                              />
                              <span class="tier__unit">{{
                                tier.type === 'PERCENT' ? '%' : currency.symbol
                              }}</span>
                            </div>
                            @if (errors()[valueId]; as e) {
                              <span class="field__error" [id]="valueId + '-error'">{{ e }}</span>
                            }
                          </div>
                          @if (data.canEditFees) {
                            <button
                              type="button"
                              class="tier__remove"
                              [attr.aria-label]="
                                'Supprimer la plage ' + (i + 1) + ' — ' + operationLabels[op]
                              "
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
                  }
                </li>
              }
            </ul>
            <p class="field__hint">
              Chaque plage s'applique à partir de son seuil (montant de l'opération) jusqu'au seuil
              suivant ; la première commence à 0. Sans plage, les frais sont à définir.
            </p>
          </section>
        }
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
            {{ saving() ? 'Enregistrement…' : confirmLabel() }}
          </button>
        } @else {
          <button type="button" class="btn btn--secondary" (click)="ref.close()">
            {{ editable ? 'Annuler' : 'Fermer' }}
          </button>
          @if (editable) {
            <button
              type="button"
              class="btn btn--primary"
              [disabled]="!detail() || changes().length === 0"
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
export class RatesFeesDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<RatesFeesData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);
  private readonly injector = inject(Injector);

  readonly currency = this.data.currency;
  readonly reference = DEFAULT_CURRENCY;
  readonly editable = this.data.canEditRate || this.data.canEditFees;
  readonly maxTiers = MAX_FEE_TIERS;
  readonly operationLabels = FEE_OPERATION_LABELS;
  readonly payerLabels = FEE_PAYER_LABELS;
  readonly sourceLabels = RATE_SOURCE_LABELS;
  readonly formatDateTime = formatDateTime;
  readonly show = (v: string) => displayDecimal(v, 'rate');

  readonly detail = signal<CurrencyDetailDto | null>(null);
  readonly market = signal<MarketRateDto | null>(null);
  readonly marketLoading = signal(false);
  readonly marketError = signal<string | null>(null);

  readonly buy = signal('');
  readonly sell = signal('');
  /** Valeurs reprises du taux du marché (source API), tant qu'elles ne sont pas retouchées. */
  readonly fromMarket = signal(false);
  /** Plages saisies, par opération (D29). */
  readonly tierDraft = signal<Record<string, TierDraft[]>>({});
  /** Opérations dépliées. */
  readonly opened = signal<ReadonlySet<string>>(new Set());
  /** Payeur choisi, pour les opérations où il est modifiable (Paiement NFC, D34). */
  readonly payerDraft = signal<Record<string, FeePayer>>({});

  readonly reviewing = signal(false);
  readonly saving = signal(false);

  readonly currentRate = computed(() => this.detail()?.rate?.current ?? null);
  readonly history = computed(() => this.detail()?.rate?.history ?? []);
  readonly fees = computed<FeeDto[] | null>(() => {
    const list = this.detail()?.fees;
    if (!list) return null;
    const order = (op: string) => FEE_OPERATIONS.indexOf(op as (typeof FEE_OPERATIONS)[number]);
    return [...list].sort((a, b) => order(a.operation) - order(b.operation));
  });

  readonly errors = computed<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const [op, tiers] of Object.entries(this.tierDraft())) {
      tiers.forEach((tier, i) => {
        if (i > 0) {
          const fromId = this.tierId(op, i, 'from');
          const e = decimalError(tier.from, 'amount', true, this.currency.decimals);
          const previous = i === 1 ? '0' : fromInput(tiers[i - 1]!.from);
          if (e) out[fromId] = e;
          else if (previous !== null && Number(fromInput(tier.from)) <= Number(previous)) {
            out[fromId] = 'Doit être supérieur au seuil précédent.';
          }
        }
        const e = decimalError(
          tier.value,
          tier.type === 'PERCENT' ? 'percent' : 'amount',
          true,
          this.currency.decimals,
        );
        if (e) out[this.tierId(op, i, 'value')] = e;
      });
    }
    return out;
  });

  readonly rateChanged = computed(() => {
    const detail = this.detail();
    if (!detail?.rate) return false;
    const current = detail.rate.current;
    return (
      !sameDecimal(current?.buy ?? null, fromInput(this.buy())) ||
      !sameDecimal(current?.sell ?? null, fromInput(this.sell()))
    );
  });

  /** Opérations dont les plages ou le payeur ont changé, avec ce qu'il faut envoyer à l'API. */
  readonly changedFees = computed(() =>
    (this.detail()?.fees ?? [])
      .map((fee) => {
        const tiers = this.tiersOf(fee.operation);
        const payer = this.payerOf(fee);
        const tiersChanged = !sameTierList(fee.tiers, tiers);
        const payerChanged = payer !== fee.payer;
        return tiersChanged || payerChanged
          ? { fee, tiers, payer, tiersChanged, payerChanged }
          : null;
      })
      .filter((x) => x !== null),
  );

  readonly changes = computed<ValueChange[]>(() => {
    const list: ValueChange[] = [];
    const symbol = this.currency.symbol;
    if (this.rateChanged()) {
      const current = this.detail()!.rate!.current;
      const section = `Taux de change${this.fromMarket() ? ' (taux du marché)' : ''}`;
      const label = (kind: string) => `1 ${this.currency.code} → ${this.reference} (${kind})`;
      list.push(
        {
          section,
          label: label('achat'),
          before: displayDecimal(current?.buy ?? null, 'rate'),
          after: displayDecimal(fromInput(this.buy()), 'rate'),
        },
        {
          section,
          label: label('vente'),
          before: displayDecimal(current?.sell ?? null, 'rate'),
          after: displayDecimal(fromInput(this.sell()), 'rate'),
        },
      );
    }
    for (const { fee, tiers, payer, tiersChanged, payerChanged } of this.changedFees()) {
      if (tiersChanged) {
        list.push({
          section: `Frais en ${this.currency.code}`,
          label: FEE_OPERATION_LABELS[fee.operation],
          before: describeTiers(fee.tiers, symbol, this.currency.decimals),
          after: describeTiers(tiers, symbol, this.currency.decimals),
        });
      }
      if (payerChanged) {
        list.push({
          section: `Frais en ${this.currency.code}`,
          label: `${FEE_OPERATION_LABELS[fee.operation]} · payé par`,
          before: FEE_PAYER_LABELS[fee.payer],
          after: FEE_PAYER_LABELS[payer],
        });
      }
    }
    return list;
  });

  readonly confirmLabel = computed(() =>
    this.changes().length === 1
      ? 'Enregistrer la modification'
      : `Enregistrer les ${this.changes().length} modifications`,
  );

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const detail = await this.api.currencyDetail(this.currency.code);
      this.buy.set(toInput(detail.rate?.current?.buy ?? null));
      this.sell.set(toInput(detail.rate?.current?.sell ?? null));
      this.tierDraft.set(
        Object.fromEntries(
          (detail.fees ?? []).map((f) => [
            f.operation,
            f.tiers.map((t) => ({
              id: this.nextId++,
              from: toInput(t.from),
              type: t.type,
              value: toInput(t.value),
            })),
          ]),
        ),
      );
      this.detail.set(detail);
      if (!detail.isReference) void this.loadMarket();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    }
  }

  async loadMarket(): Promise<void> {
    this.marketLoading.set(true);
    this.marketError.set(null);
    try {
      this.market.set(await this.api.marketRate(this.currency.code));
    } catch (err) {
      this.market.set(null);
      this.marketError.set(toApiError(err).message);
    } finally {
      this.marketLoading.set(false);
    }
  }

  /** Reprend le cours du marché pour l'achat et la vente (à ajuster si besoin). */
  useMarket(): void {
    const m = this.market();
    if (!m) return;
    this.buy.set(toInput(m.rate));
    this.sell.set(toInput(m.rate));
    this.fromMarket.set(true);
  }

  /** Revient au taux enregistré (annule « Utiliser ce taux »). */
  undoMarket(): void {
    const current = this.detail()?.rate?.current ?? null;
    this.buy.set(toInput(current?.buy ?? null));
    this.sell.set(toInput(current?.sell ?? null));
    this.fromMarket.set(false);
  }

  /** « 1 USD = 2 274,78 CDF », ou achat / vente s'ils diffèrent. */
  rateText(buy: string, sell: string): string {
    const b = fromInput(buy);
    const s = fromInput(sell);
    const head = `1 ${this.currency.code} =`;
    if (b === null || s === null) return '—';
    return sameDecimal(b, s)
      ? `${head} ${displayDecimal(b, 'rate')} ${this.reference}`
      : `${head} ${displayDecimal(b, 'rate')} (achat) · ${displayDecimal(s, 'rate')} (vente) ${this.reference}`;
  }

  // ── Plages de frais ─────────────────────────────────────────

  private nextId = 1;

  draftOf(op: string): TierDraft[] {
    return this.tierDraft()[op] ?? [];
  }

  /** Plages saisies, normalisées pour l'API (la première commence toujours à 0). */
  tiersOf(op: string): FeeTierDto[] {
    return this.draftOf(op).map((t, i) => ({
      from: i === 0 ? '0' : (fromInput(t.from) ?? ''),
      type: t.type,
      value: fromInput(t.value) ?? '',
    }));
  }

  isOpen(op: string): boolean {
    return this.opened().has(op);
  }

  isChanged(op: string): boolean {
    return this.changedFees().some((x) => x.fee.operation === op);
  }

  toggleLabel(op: string): string {
    if (this.isOpen(op)) return 'Replier';
    if (!this.data.canEditFees) return 'Voir';
    return this.draftOf(op).length ? 'Modifier' : 'Définir';
  }

  /** Payeurs proposés si l'admin peut choisir qui paie (Paiement NFC) ; sinon null. */
  payerChoices(op: string): readonly FeePayer[] | null {
    return EDITABLE_FEE_PAYERS[op as FeeOperation] ?? null;
  }

  payerOf(fee: FeeDto): FeePayer {
    return this.payerDraft()[fee.operation] ?? fee.payer;
  }

  setPayer(op: string, payer: FeePayer): void {
    this.payerDraft.update((d) => ({ ...d, [op]: payer }));
  }

  toggle(op: string): void {
    const next = new Set(this.opened());
    if (next.has(op)) next.delete(op);
    else {
      next.add(op);
      // Première ouverture d'une opération sans plage : une plage « à partir de 0 » à remplir
      if (this.data.canEditFees && this.draftOf(op).length === 0) this.addTier(op);
    }
    this.opened.set(next);
  }

  summary(op: string): string {
    return describeTiers(
      this.draftOf(op).map((t, i) => ({
        from: i === 0 ? '0' : fromInput(t.from),
        type: t.type,
        value: fromInput(t.value),
      })),
      this.currency.symbol,
      this.currency.decimals,
    );
  }

  /** Borne haute d'une plage = seuil de la suivante. */
  nextBound(op: string, index: number): string {
    const next = this.draftOf(op)[index + 1];
    const value = next ? fromInput(next.from) : null;
    return value === null
      ? '…'
      : displayDecimal(value, 'amount', this.currency.symbol, this.currency.decimals);
  }

  tierId(op: string, index: number, field: 'from' | 'type' | 'value'): string {
    return `tier-${op}-${index}-${field}`;
  }

  setTier(op: string, index: number, field: 'from' | 'type' | 'value', value: string): void {
    this.tierDraft.update((d) => ({
      ...d,
      [op]: (d[op] ?? []).map((t, i) =>
        i === index ? { ...t, [field]: field === 'type' ? (value as FeeTierType) : value } : t,
      ),
    }));
  }

  addTier(op: string): void {
    const tiers = this.draftOf(op);
    const last = tiers.at(-1);
    this.tierDraft.update((d) => ({
      ...d,
      [op]: [
        ...tiers,
        {
          id: this.nextId++,
          from: tiers.length ? '' : '0',
          type: last?.type ?? 'FIXED',
          value: '',
        },
      ],
    }));
  }

  removeTier(op: string, index: number): void {
    this.tierDraft.update((d) => ({
      ...d,
      [op]: (d[op] ?? [])
        .filter((_, i) => i !== index)
        // La nouvelle première plage commence à 0
        .map((t, i) => (i === 0 ? { ...t, from: '0' } : t)),
    }));
  }

  review(): void {
    const firstInvalid = Object.keys(this.errors())[0];
    if (firstInvalid) {
      this.snackbar.error('Corrigez les valeurs signalées en rouge.');
      // Déplie l'opération concernée avant d'y placer le focus
      const op = /^tier-(.+)-\d+-\w+$/.exec(firstInvalid)?.[1];
      if (op && !this.isOpen(op)) this.opened.set(new Set([...this.opened(), op]));
      afterNextRender(() => document.getElementById(firstInvalid)?.focus(), {
        injector: this.injector,
      });
      return;
    }
    if (this.changes().length > 0) this.reviewing.set(true);
  }

  async save(): Promise<void> {
    this.saving.set(true);
    const count = this.changes().length;
    try {
      if (this.rateChanged()) {
        await this.api.createExchangeRate({
          base: this.currency.code,
          buy: fromInput(this.buy())!,
          sell: fromInput(this.sell())!,
          source: this.fromMarket() ? 'API' : 'MANUAL',
        });
      }
      const fees = this.changedFees().map(({ fee, tiers, payer, payerChanged }) => ({
        operation: fee.operation,
        tiers,
        ...(payerChanged ? { payer } : {}),
      }));
      if (fees.length > 0) await this.api.updateFees({ currency: this.currency.code, fees });
      this.ref.close(
        `${this.currency.code} : ${count === 1 ? '1 modification enregistrée' : `${count} modifications enregistrées`}.`,
      );
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
      this.reviewing.set(false);
    } finally {
      this.saving.set(false);
    }
  }
}
