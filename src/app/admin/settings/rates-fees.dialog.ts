import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  DEFAULT_CURRENCY,
  FEE_OPERATIONS,
  FEE_OPERATION_LABELS,
  FEE_PAYER_LABELS,
  RATE_SOURCE_LABELS,
  formatDateTime,
} from '../../domain';
import type { CurrencyDetailDto, CurrencyDto, FeeDto, MarketRateDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { ChangesTableComponent } from '../../shared/ui/changes-table.component';
import type { ValueChange } from '../../shared/ui/changes-table.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import {
  FEE_FIELDS,
  decimalError,
  displayDecimal,
  fromInput,
  sameDecimal,
  toInput,
} from './settings-values';
import type { FeeField } from './settings-values';

export interface RatesFeesData {
  currency: CurrencyDto;
  /** « Devises et taux : modifier ». */
  canEditRate: boolean;
  /** « Frais et limites : modifier ». */
  canEditFees: boolean;
}

/**
 * Fenêtre « Taux & Frais » d'une devise (D28) : taux 1 XXX → CDF (taux du marché ExchangeRate-API,
 * saisie achat / vente, historique) et grille des 8 frais. Récapitulatif avant → après avant d'enregistrer.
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
      @if (error()) {
        <p class="alert alert--error" role="alert">{{ error() }}</p>
      }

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
                  <span class="market__source">
                    Source :
                    <a [href]="m.providerUrl" target="_blank" rel="noopener noreferrer">{{
                      m.provider
                    }}</a>
                    · mis à jour le {{ formatDateTime(m.providerUpdatedAt) }}
                  </span>
                } @else {
                  <span class="market__value market__value--muted">{{ marketError() }}</span>
                  <button type="button" class="link-button" (click)="loadMarket()">
                    Réessayer
                  </button>
                }
              </div>
              @if (data.canEditRate && market()) {
                <button type="button" class="btn btn--secondary btn--sm" (click)="useMarket()">
                  Utiliser ce taux
                </button>
              }
            </div>

            <div class="rf__pair">
              <div class="field">
                <label for="rf-buy" class="field__label"
                  >1 {{ currency.code }} → {{ reference }} (achat)</label
                >
                <input
                  id="rf-buy"
                  class="input"
                  inputmode="decimal"
                  autocomplete="off"
                  placeholder="Taux du jour"
                  [value]="buy()"
                  [disabled]="!data.canEditRate"
                  [attr.aria-invalid]="errors()['rf-buy'] ? true : null"
                  [attr.aria-describedby]="errors()['rf-buy'] ? 'rf-buy-error' : null"
                  (input)="setRate('buy', $any($event.target).value)"
                />
                @if (errors()['rf-buy']; as e) {
                  <span class="field__error" id="rf-buy-error">{{ e }}</span>
                }
              </div>
              <div class="field">
                <label for="rf-sell" class="field__label"
                  >1 {{ currency.code }} → {{ reference }} (vente)</label
                >
                <input
                  id="rf-sell"
                  class="input"
                  inputmode="decimal"
                  autocomplete="off"
                  placeholder="Taux du jour"
                  [value]="sell()"
                  [disabled]="!data.canEditRate"
                  [attr.aria-invalid]="errors()['rf-sell'] ? true : null"
                  [attr.aria-describedby]="errors()['rf-sell'] ? 'rf-sell-error' : null"
                  (input)="setRate('sell', $any($event.target).value)"
                />
                @if (errors()['rf-sell']; as e) {
                  <span class="field__error" id="rf-sell-error">{{ e }}</span>
                }
              </div>
            </div>
            <p class="field__hint">
              @if (currentRate(); as r) {
                Taux enregistré le {{ formatDateTime(r.createdAt) }}
                @if (r.createdBy) {
                  par {{ r.createdBy }}
                }
                · {{ sourceLabels[r.source] }}
              } @else {
                Aucun taux enregistré pour l'instant.
              }
              @if (fromMarket()) {
                · <strong>valeurs reprises du taux du marché</strong>
              }
            </p>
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

        <!-- Frais -->
        @if (fees(); as list) {
          <section class="rf__section" aria-labelledby="rf-fees-title">
            <h3 class="rf__title" id="rf-fees-title">
              Frais en {{ currency.code }}
              <span class="rf__title-note">· case vide = à définir</span>
            </h3>
            <div class="rf__frame">
              <table class="table table--compact table--stack rf__fees">
                <thead>
                  <tr>
                    <th scope="col">Opération</th>
                    @for (f of feeFields; track f.key) {
                      <th scope="col">{{ f.label }}</th>
                    }
                    <th scope="col">Payé par</th>
                  </tr>
                </thead>
                <tbody>
                  @for (fee of list; track fee.operation) {
                    <tr>
                      <th scope="row" class="rf__op">{{ operationLabels[fee.operation] }}</th>
                      @for (f of feeFields; track f.key) {
                        @let id = feeId(fee.operation, f.key);
                        <td [attr.data-label]="f.label">
                          <div class="rf__cell">
                            <input
                              class="input input--cell"
                              inputmode="decimal"
                              autocomplete="off"
                              placeholder="—"
                              [id]="id"
                              [value]="feeValue(fee, f.key)"
                              [disabled]="!data.canEditFees"
                              [attr.aria-label]="f.label + ' — ' + operationLabels[fee.operation]"
                              [attr.aria-invalid]="errors()[id] ? true : null"
                              [attr.aria-describedby]="errors()[id] ? id + '-error' : null"
                              (input)="setFee(fee, f.key, $any($event.target).value)"
                            />
                            @if (errors()[id]; as e) {
                              <span class="field__error" [id]="id + '-error'">{{ e }}</span>
                            }
                          </div>
                        </td>
                      }
                      <td data-label="Payé par" class="rf__payer">
                        {{ payerLabels[fee.payer] }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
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

  readonly currency = this.data.currency;
  readonly reference = DEFAULT_CURRENCY;
  readonly editable = this.data.canEditRate || this.data.canEditFees;
  readonly feeFields = FEE_FIELDS;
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
  readonly feeDraft = signal<Record<string, Record<FeeField, string>>>({});

  readonly reviewing = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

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
    const detail = this.detail();
    if (!detail) return out;
    if (detail.rate) {
      const required = !!detail.rate.current || !!fromInput(this.buy()) || !!fromInput(this.sell());
      const b = decimalError(this.buy(), 'rate', required);
      const s = decimalError(this.sell(), 'rate', required);
      if (b) out['rf-buy'] = b;
      if (s) out['rf-sell'] = s;
      if (!b && !s && Number(fromInput(this.buy())) > Number(fromInput(this.sell()))) {
        out['rf-buy'] = "L'achat doit être inférieur ou égal à la vente.";
      }
    }
    for (const fee of detail.fees ?? []) {
      const draft = this.feeDraft()[fee.operation];
      if (!draft) continue;
      for (const f of FEE_FIELDS) {
        const e = decimalError(draft[f.key], f.kind);
        if (e) out[this.feeId(fee.operation, f.key)] = e;
      }
      const min = fromInput(draft.min);
      const max = fromInput(draft.max);
      const id = this.feeId(fee.operation, 'max');
      if (!out[id] && min !== null && max !== null && Number(min) > Number(max)) {
        out[id] = 'Le maximum doit être supérieur ou égal au minimum.';
      }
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

  readonly changedFees = computed(() =>
    (this.detail()?.fees ?? [])
      .map((fee) => {
        const draft = this.feeDraft()[fee.operation]!;
        const row = {
          operation: fee.operation,
          fixed: fromInput(draft.fixed),
          percent: fromInput(draft.percent),
          min: fromInput(draft.min),
          max: fromInput(draft.max),
        };
        return FEE_FIELDS.some((f) => !sameDecimal(fee[f.key], row[f.key])) ? { fee, row } : null;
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
    for (const { fee, row } of this.changedFees()) {
      for (const f of FEE_FIELDS) {
        if (!sameDecimal(fee[f.key], row[f.key])) {
          list.push({
            section: `Frais en ${this.currency.code}`,
            label: `${FEE_OPERATION_LABELS[fee.operation]} · ${f.label}`,
            before: displayDecimal(fee[f.key], f.kind, symbol),
            after: displayDecimal(row[f.key], f.kind, symbol),
          });
        }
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
      this.feeDraft.set(
        Object.fromEntries(
          (detail.fees ?? []).map((f) => [
            f.operation,
            {
              fixed: toInput(f.fixed),
              percent: toInput(f.percent),
              min: toInput(f.min),
              max: toInput(f.max),
            },
          ]),
        ),
      );
      this.detail.set(detail);
      if (!detail.isReference) void this.loadMarket();
    } catch (err) {
      this.error.set(toApiError(err).message);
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
    this.error.set(null);
  }

  setRate(which: 'buy' | 'sell', value: string): void {
    (which === 'buy' ? this.buy : this.sell).set(value);
    this.fromMarket.set(false);
    this.error.set(null);
  }

  feeId(operation: string, field: FeeField): string {
    return `rf-fee-${operation}-${field}`;
  }

  feeValue(fee: FeeDto, field: FeeField): string {
    return this.feeDraft()[fee.operation]?.[field] ?? '';
  }

  setFee(fee: FeeDto, field: FeeField, value: string): void {
    this.feeDraft.update((d) => ({
      ...d,
      [fee.operation]: { ...d[fee.operation]!, [field]: value },
    }));
    this.error.set(null);
  }

  review(): void {
    const firstInvalid = Object.keys(this.errors())[0];
    if (firstInvalid) {
      this.error.set('Corrigez les valeurs signalées en rouge.');
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    if (this.changes().length > 0) this.reviewing.set(true);
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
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
      const fees = this.changedFees().map((x) => x.row);
      if (fees.length > 0) await this.api.updateFees({ currency: this.currency.code, fees });
      this.ref.close(
        `${this.currency.code} : ${count === 1 ? '1 modification enregistrée' : `${count} modifications enregistrées`}.`,
      );
    } catch (err) {
      this.error.set(toApiError(err).message);
      this.reviewing.set(false);
    } finally {
      this.saving.set(false);
    }
  }
}
