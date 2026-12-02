import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  FEE_OPERATIONS,
  FEE_OPERATION_LABELS,
  FEE_PAYER_LABELS,
  KYC_LEVELS,
  RATE_SOURCE_LABELS,
  formatDateTime,
} from '../../domain';
import type {
  CurrencyCode,
  FeeDto,
  FeeOperation,
  KycLimitDto,
  SettingsResponse,
} from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { ConfirmSettingsDialog } from './confirm-settings.dialog';
import type { SettingChange } from './confirm-settings.dialog';
import { decimalError, displayDecimal, fromInput, sameDecimal, toInput } from './settings-values';
import type { DecimalKind } from './settings-values';

export type FeeField = 'fixed' | 'percent' | 'min' | 'max';
export type LimitField = 'perTransaction' | 'perDay' | 'maxBalance';
type Draft<F extends string> = Record<string, Record<F, string>>;

export const FEE_FIELDS: { key: FeeField; label: string; kind: DecimalKind }[] = [
  { key: 'fixed', label: 'Frais fixe', kind: 'amount' },
  { key: 'percent', label: 'Frais en %', kind: 'percent' },
  { key: 'min', label: 'Minimum', kind: 'amount' },
  { key: 'max', label: 'Maximum', kind: 'amount' },
];
export const LIMIT_FIELDS: { key: LimitField; label: string }[] = [
  { key: 'perTransaction', label: 'Par transaction' },
  { key: 'perDay', label: 'Par jour' },
  { key: 'maxBalance', label: 'Solde maximum' },
];

const feeKey = (operation: string, currency: string) => `${operation}:${currency}`;
const limitKey = (level: number, currency: string) => `${level}:${currency}`;
/** Identifiants des cases (servent aussi de clés d'erreur, pour y placer le focus). */
export const feeInputId = (op: string, cur: string, field: FeeField) => `fee-${op}-${cur}-${field}`;
export const limitInputId = (level: number, cur: string, field: LimitField) =>
  `limit-${level}-${cur}-${field}`;

/**
 * /admin/parametres — maquette Frais.dc.html : devises, taux USD → CDF, grille de frais,
 * plafonds KYC (D4, sélecteur CDF / USD) et modules. Un seul bouton « Enregistrer les modifications »,
 * après une confirmation qui montre chaque ancienne et nouvelle valeur (D24).
 */
@Component({
  selector: 'kp-settings-page',
  imports: [PageHeaderComponent, BadgeComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.page.html',
  styleUrl: './settings.page.scss',
})
export class SettingsPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly store = inject(AuthStore);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);

  readonly operations = FEE_OPERATIONS;
  readonly operationLabels = FEE_OPERATION_LABELS;
  readonly payerLabels = FEE_PAYER_LABELS;
  readonly levels = KYC_LEVELS;
  readonly feeFields = FEE_FIELDS;
  readonly limitFields = LIMIT_FIELDS;
  readonly sourceLabels = RATE_SOURCE_LABELS;
  readonly formatDateTime = formatDateTime;
  readonly displayRate = (v: string) => displayDecimal(v, 'rate');
  readonly feeInputId = feeInputId;
  readonly limitInputId = limitInputId;

  readonly data = signal<SettingsResponse | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly message = signal<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Brouillons : valeurs saisies, comparées aux valeurs enregistrées
  readonly currencyDraft = signal<Record<string, boolean>>({});
  readonly rateBuy = signal('');
  readonly rateSell = signal('');
  readonly feeDraft = signal<Draft<FeeField>>({});
  readonly limitDraft = signal<Draft<LimitField>>({});
  readonly moduleDraft = signal<Record<string, boolean>>({});

  readonly feeCurrency = signal<CurrencyCode>('CDF');
  readonly limitCurrency = signal<CurrencyCode>('CDF');

  readonly canEditCurrencies = computed(() => this.store.can('CURRENCIES', 'EDIT'));
  readonly canEditFees = computed(() => this.store.can('FEES', 'EDIT'));
  readonly canEditModules = computed(() => this.store.can('MODULES', 'EDIT'));
  readonly canEditAny = computed(
    () => this.canEditCurrencies() || this.canEditFees() || this.canEditModules(),
  );

  /** Devises proposées dans les sélecteurs des frais et plafonds : celles qui sont actives. */
  readonly activeCurrencies = computed<CurrencyCode[]>(() => {
    const list = this.data()?.currencies;
    if (!list) return ['CDF', 'USD'];
    return list.filter((c) => c.isActive).map((c) => c.code);
  });

  readonly feeRows = computed(() => this.rowsFor(this.data()?.fees, this.feeCurrency()));
  readonly limitRows = computed(() =>
    (this.data()?.limits ?? [])
      .filter((l) => l.currency === this.limitCurrency())
      .sort((a, b) => a.level - b.level),
  );

  readonly rate = computed(() => this.data()?.exchangeRate?.current ?? null);
  readonly rateHistory = computed(() => this.data()?.exchangeRate?.history ?? []);

  /** Erreurs de saisie, par identifiant de case. */
  readonly errors = computed<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    const data = this.data();
    if (!data) return out;

    if (data.exchangeRate) {
      const buy = this.rateBuy();
      const sell = this.rateSell();
      const required = !!data.exchangeRate.current || !!fromInput(buy) || !!fromInput(sell);
      const buyError = decimalError(buy, 'rate', required);
      const sellError = decimalError(sell, 'rate', required);
      if (buyError) out['rate-buy'] = buyError;
      if (sellError) out['rate-sell'] = sellError;
      if (!buyError && !sellError && Number(fromInput(buy)) > Number(fromInput(sell))) {
        out['rate-buy'] = "L'achat doit être inférieur ou égal à la vente.";
      }
    }

    for (const fee of data.fees ?? []) {
      const draft = this.feeDraft()[feeKey(fee.operation, fee.currency)];
      if (!draft) continue;
      for (const f of FEE_FIELDS) {
        const error = decimalError(draft[f.key], f.kind);
        if (error) out[feeInputId(fee.operation, fee.currency, f.key)] = error;
      }
      const min = fromInput(draft.min);
      const max = fromInput(draft.max);
      const id = feeInputId(fee.operation, fee.currency, 'max');
      if (!out[id] && min !== null && max !== null && Number(min) > Number(max)) {
        out[id] = 'Le maximum doit être supérieur ou égal au minimum.';
      }
    }

    for (const limit of data.limits ?? []) {
      const draft = this.limitDraft()[limitKey(limit.level, limit.currency)];
      if (!draft) continue;
      for (const f of LIMIT_FIELDS) {
        const error = decimalError(draft[f.key], 'amount');
        if (error) out[limitInputId(limit.level, limit.currency, f.key)] = error;
      }
      const perTx = fromInput(draft.perTransaction);
      const perDay = fromInput(draft.perDay);
      const id = limitInputId(limit.level, limit.currency, 'perTransaction');
      if (!out[id] && perTx !== null && perDay !== null && Number(perTx) > Number(perDay)) {
        out[id] = 'Ne peut pas dépasser le plafond par jour.';
      }
    }
    return out;
  });

  /** Liste des modifications (affichée dans la fenêtre de confirmation). */
  readonly changes = computed<SettingChange[]>(() => {
    const data = this.data();
    if (!data) return [];
    const list: SettingChange[] = [];

    for (const c of data.currencies ?? []) {
      const next = this.currencyDraft()[c.code];
      if (next !== undefined && next !== c.isActive) {
        list.push({
          section: 'Devises',
          label: `${c.code} · ${c.name}`,
          before: c.isActive ? 'Active' : 'Désactivée',
          after: next ? 'Active' : 'Désactivée',
        });
      }
    }

    if (this.rateChanged()) {
      const current = data.exchangeRate?.current ?? null;
      const show = (v: string | null) => displayDecimal(v, 'rate');
      list.push(
        {
          section: 'Taux de change',
          label: '1 USD → CDF (achat)',
          before: show(current?.buy ?? null),
          after: show(fromInput(this.rateBuy())),
        },
        {
          section: 'Taux de change',
          label: '1 USD → CDF (vente)',
          before: show(current?.sell ?? null),
          after: show(fromInput(this.rateSell())),
        },
      );
    }

    for (const fee of data.fees ?? []) {
      const draft = this.feeDraft()[feeKey(fee.operation, fee.currency)];
      if (!draft) continue;
      for (const f of FEE_FIELDS) {
        const next = fromInput(draft[f.key]);
        if (!sameDecimal(fee[f.key], next)) {
          list.push({
            section: `Grille de frais (${fee.currency})`,
            label: `${FEE_OPERATION_LABELS[fee.operation]} · ${f.label}`,
            before: displayDecimal(fee[f.key], f.kind, fee.currency),
            after: displayDecimal(next, f.kind, fee.currency),
          });
        }
      }
    }

    for (const limit of data.limits ?? []) {
      const draft = this.limitDraft()[limitKey(limit.level, limit.currency)];
      if (!draft) continue;
      for (const f of LIMIT_FIELDS) {
        const next = fromInput(draft[f.key]);
        if (!sameDecimal(limit[f.key], next)) {
          list.push({
            section: `Plafonds KYC (${limit.currency})`,
            label: `Niveau ${limit.level} · ${f.label}`,
            before: displayDecimal(limit[f.key], 'amount', limit.currency),
            after: displayDecimal(next, 'amount', limit.currency),
          });
        }
      }
    }

    for (const m of data.modules ?? []) {
      const next = this.moduleDraft()[m.key];
      if (next !== undefined && next !== m.enabled) {
        list.push({
          section: 'Modules',
          label: m.name,
          before: m.enabled ? 'Activé' : 'Désactivé',
          after: next ? 'Activé' : 'Désactivé',
        });
      }
    }
    return list;
  });

  readonly dirty = computed(() => this.changes().length > 0);

  constructor() {
    void this.load(true);
  }

  // ── Chargement ──────────────────────────────────────────────

  async load(resetDrafts: boolean): Promise<void> {
    this.loading.set(true);
    try {
      const data = await this.api.settings();
      this.data.set(data);
      if (resetDrafts) this.resetDrafts(data);
      if (!this.activeCurrencies().includes(this.feeCurrency())) this.feeCurrency.set('CDF');
      if (!this.activeCurrencies().includes(this.limitCurrency())) this.limitCurrency.set('CDF');
      this.scrollToFragment();
    } catch (err) {
      this.message.set({ kind: 'error', text: toApiError(err).message });
    } finally {
      this.loading.set(false);
    }
  }

  resetDrafts(data: SettingsResponse | null = this.data()): void {
    if (!data) return;
    this.currencyDraft.set(
      Object.fromEntries((data.currencies ?? []).map((c) => [c.code, c.isActive])),
    );
    this.rateBuy.set(toInput(data.exchangeRate?.current?.buy ?? null));
    this.rateSell.set(toInput(data.exchangeRate?.current?.sell ?? null));
    this.feeDraft.set(
      Object.fromEntries(
        (data.fees ?? []).map((f) => [
          feeKey(f.operation, f.currency),
          {
            fixed: toInput(f.fixed),
            percent: toInput(f.percent),
            min: toInput(f.min),
            max: toInput(f.max),
          },
        ]),
      ),
    );
    this.limitDraft.set(
      Object.fromEntries(
        (data.limits ?? []).map((l) => [
          limitKey(l.level, l.currency),
          {
            perTransaction: toInput(l.perTransaction),
            perDay: toInput(l.perDay),
            maxBalance: toInput(l.maxBalance),
          },
        ]),
      ),
    );
    this.moduleDraft.set(Object.fromEntries((data.modules ?? []).map((m) => [m.key, m.enabled])));
  }

  /** Lien « Modules » du menu : /admin/parametres#modules, une fois la section affichée. */
  private scrollToFragment(): void {
    const fragment = this.route.snapshot.fragment;
    if (!fragment) return;
    afterNextRender(() => document.getElementById(fragment)?.scrollIntoView({ block: 'start' }), {
      injector: this.injector,
    });
  }

  // ── Saisie ──────────────────────────────────────────────────

  feeValue(fee: FeeDto, field: FeeField): string {
    return this.feeDraft()[feeKey(fee.operation, fee.currency)]?.[field] ?? '';
  }

  setFee(fee: FeeDto, field: FeeField, value: string): void {
    const key = feeKey(fee.operation, fee.currency);
    this.feeDraft.update((d) => ({ ...d, [key]: { ...d[key]!, [field]: value } }));
    this.message.set(null);
  }

  limitValue(limit: KycLimitDto, field: LimitField): string {
    return this.limitDraft()[limitKey(limit.level, limit.currency)]?.[field] ?? '';
  }

  setLimit(limit: KycLimitDto, field: LimitField, value: string): void {
    const key = limitKey(limit.level, limit.currency);
    this.limitDraft.update((d) => ({ ...d, [key]: { ...d[key]!, [field]: value } }));
    this.message.set(null);
  }

  setCurrency(code: string, active: boolean): void {
    this.currencyDraft.update((d) => ({ ...d, [code]: active }));
    this.message.set(null);
  }

  setModule(key: string, enabled: boolean): void {
    this.moduleDraft.update((d) => ({ ...d, [key]: enabled }));
    this.message.set(null);
  }

  setRate(which: 'buy' | 'sell', value: string): void {
    (which === 'buy' ? this.rateBuy : this.rateSell).set(value);
    this.message.set(null);
  }

  private rateChanged(): boolean {
    const current = this.data()?.exchangeRate?.current ?? null;
    if (!this.data()?.exchangeRate) return false;
    return (
      !sameDecimal(current?.buy ?? null, fromInput(this.rateBuy())) ||
      !sameDecimal(current?.sell ?? null, fromInput(this.rateSell()))
    );
  }

  // ── Enregistrement ──────────────────────────────────────────

  async save(): Promise<void> {
    const errors = this.errors();
    const firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) {
      this.message.set({ kind: 'error', text: 'Corrigez les valeurs signalées en rouge.' });
      this.focusField(firstInvalid);
      return;
    }
    const changes = this.changes();
    if (changes.length === 0) return;

    const ref = this.dialog.open<boolean, SettingChange[]>(ConfirmSettingsDialog, {
      data: changes,
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--wide'],
      ariaLabelledBy: 'confirm-settings-title',
    });
    if (!(await firstValueFrom(ref.closed))) return;

    this.saving.set(true);
    this.message.set(null);
    try {
      await this.persist();
      this.message.set({
        kind: 'success',
        text:
          changes.length === 1
            ? '1 modification enregistrée.'
            : `${changes.length} modifications enregistrées.`,
      });
      await this.load(true);
    } catch (err) {
      // Ce qui a été enregistré avant l'erreur n'apparaît plus comme modifié ; le reste est conservé.
      this.message.set({ kind: 'error', text: toApiError(err).message });
      await this.load(false);
    } finally {
      this.saving.set(false);
    }
  }

  /** Envoie les modifications section par section (taux, frais, plafonds, modules, puis devises). */
  private async persist(): Promise<void> {
    const data = this.data()!;

    if (this.rateChanged()) {
      await this.api.createExchangeRate({
        buy: fromInput(this.rateBuy())!,
        sell: fromInput(this.rateSell())!,
        source: 'MANUAL',
      });
    }

    for (const currency of ['CDF', 'USD'] as CurrencyCode[]) {
      const fees = (data.fees ?? [])
        .filter((f) => f.currency === currency)
        .map((f) => {
          const draft = this.feeDraft()[feeKey(f.operation, f.currency)]!;
          const row = {
            operation: f.operation,
            fixed: fromInput(draft.fixed),
            percent: fromInput(draft.percent),
            min: fromInput(draft.min),
            max: fromInput(draft.max),
          };
          const changed = FEE_FIELDS.some((x) => !sameDecimal(f[x.key], row[x.key]));
          return changed ? row : null;
        })
        .filter((r) => r !== null);
      if (fees.length > 0) await this.api.updateFees({ currency, fees });

      const limits = (data.limits ?? [])
        .filter((l) => l.currency === currency)
        .map((l) => {
          const draft = this.limitDraft()[limitKey(l.level, l.currency)]!;
          const row = {
            level: l.level,
            perTransaction: fromInput(draft.perTransaction),
            perDay: fromInput(draft.perDay),
            maxBalance: fromInput(draft.maxBalance),
          };
          const changed = LIMIT_FIELDS.some((x) => !sameDecimal(l[x.key], row[x.key]));
          return changed ? row : null;
        })
        .filter((r) => r !== null);
      if (limits.length > 0) await this.api.updateLimits({ currency, limits });
    }

    for (const m of data.modules ?? []) {
      const next = this.moduleDraft()[m.key];
      if (next !== undefined && next !== m.enabled) await this.api.setModuleEnabled(m.key, next);
    }

    // En dernier : désactiver une devise bloque ensuite la modification de ses frais.
    for (const c of data.currencies ?? []) {
      const next = this.currencyDraft()[c.code];
      if (next !== undefined && next !== c.isActive) await this.api.setCurrencyActive(c.code, next);
    }
  }

  /** Place le focus sur une case en erreur (en affichant la bonne devise au besoin). */
  private focusField(id: string): void {
    const match = /^(fee|limit)-.+-(CDF|USD)-/.exec(id);
    if (match?.[1] === 'fee') this.feeCurrency.set(match[2] as CurrencyCode);
    if (match?.[1] === 'limit') this.limitCurrency.set(match[2] as CurrencyCode);
    afterNextRender(() => document.getElementById(id)?.focus(), { injector: this.injector });
  }

  private rowsFor(fees: FeeDto[] | null | undefined, currency: CurrencyCode): FeeDto[] {
    const order = (op: FeeOperation) => FEE_OPERATIONS.indexOf(op);
    return (fees ?? [])
      .filter((f) => f.currency === currency)
      .sort((a, b) => order(a.operation) - order(b.operation));
  }
}
