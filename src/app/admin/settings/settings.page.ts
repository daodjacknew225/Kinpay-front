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
  DEFAULT_CURRENCY,
  FEE_OPERATIONS,
  FEE_OPERATION_LABELS,
  FEE_PAYER_LABELS,
  KYC_LEVELS,
  RATE_SOURCE_LABELS,
  formatDateTime,
} from '../../domain';
import type {
  CurrencyCode,
  CurrencyDto,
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
import { CurrencyDialog } from './currency.dialog';
import type { CurrencyDialogData } from './currency.dialog';
import type { SettingChange } from './confirm-settings.dialog';
import { decimalError, displayDecimal, fromInput, sameDecimal, toInput } from './settings-values';
import type { DecimalKind } from './settings-values';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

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
  imports: [PageHeaderComponent, BadgeComponent, NgTemplateOutlet, SpinnerComponent],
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
  readonly rateBuy = signal('');
  readonly rateSell = signal('');
  readonly feeDraft = signal<Draft<FeeField>>({});
  readonly limitDraft = signal<Draft<LimitField>>({});
  readonly moduleDraft = signal<Record<string, boolean>>({});

  readonly feeCurrency = signal<CurrencyCode>(DEFAULT_CURRENCY);
  readonly limitCurrency = signal<CurrencyCode>(DEFAULT_CURRENCY);

  readonly canEditCurrencies = computed(() => this.store.can('CURRENCIES', 'EDIT'));
  readonly canEditFees = computed(() => this.store.can('FEES', 'EDIT'));
  readonly canEditModules = computed(() => this.store.can('MODULES', 'EDIT'));
  readonly canEditAny = computed(
    () => this.canEditCurrencies() || this.canEditFees() || this.canEditModules(),
  );

  /** Devises proposées dans les sélecteurs des frais et plafonds : celles qui sont actives. */
  readonly activeCurrencies = computed<CurrencyCode[]>(() => {
    const list = this.data()?.currencies;
    if (!list) return [DEFAULT_CURRENCY];
    return list.filter((c) => c.isActive).map((c) => c.code);
  });

  /** Symbole d'une devise (« FC », « $ », « € »), pour l'affichage des montants. */
  private readonly symbols = computed(
    () => new Map((this.data()?.currencies ?? []).map((c) => [c.code, c.symbol])),
  );
  symbolOf(code: CurrencyCode): string {
    return this.symbols().get(code) ?? code;
  }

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
            before: displayDecimal(fee[f.key], f.kind, this.symbolOf(fee.currency)),
            after: displayDecimal(next, f.kind, this.symbolOf(fee.currency)),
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
            before: displayDecimal(limit[f.key], 'amount', this.symbolOf(limit.currency)),
            after: displayDecimal(next, 'amount', this.symbolOf(limit.currency)),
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
      // Sans réinitialisation, les saisies en cours sont gardées ; seules les nouvelles lignes
      // (devise ajoutée) reçoivent leurs valeurs.
      this.resetDrafts(data, !resetDrafts);
      if (!this.activeCurrencies().includes(this.feeCurrency())) {
        this.feeCurrency.set(DEFAULT_CURRENCY);
      }
      if (!this.activeCurrencies().includes(this.limitCurrency())) {
        this.limitCurrency.set(DEFAULT_CURRENCY);
      }
      this.scrollToFragment();
    } catch (err) {
      this.message.set({ kind: 'error', text: toApiError(err).message });
    } finally {
      this.loading.set(false);
    }
  }

  /** Brouillons = valeurs enregistrées ; avec onlyMissing, seules les lignes absentes sont ajoutées. */
  resetDrafts(data: SettingsResponse | null = this.data(), onlyMissing = false): void {
    if (!data) return;
    const keep = <T>(fresh: Record<string, T>, current: Record<string, T>) =>
      onlyMissing ? { ...fresh, ...current } : fresh;
    if (!onlyMissing) {
      this.rateBuy.set(toInput(data.exchangeRate?.current?.buy ?? null));
      this.rateSell.set(toInput(data.exchangeRate?.current?.sell ?? null));
    }
    this.feeDraft.set(
      keep(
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
        this.feeDraft(),
      ),
    );
    this.limitDraft.set(
      keep(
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
        this.limitDraft(),
      ),
    );
    this.moduleDraft.set(
      keep(
        Object.fromEntries((data.modules ?? []).map((m) => [m.key, m.enabled])),
        this.moduleDraft(),
      ),
    );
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

  // ── Devises (enregistrées tout de suite, par leur propre fenêtre) ──

  async addCurrency(): Promise<void> {
    await this.openCurrencyDialog({ mode: 'create' });
  }

  async editCurrency(currency: CurrencyDto): Promise<void> {
    await this.openCurrencyDialog({ mode: 'edit', currency });
  }

  private async openCurrencyDialog(data: CurrencyDialogData): Promise<void> {
    const ref = this.dialog.open<string, CurrencyDialogData>(CurrencyDialog, {
      data,
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'currency-title',
    });
    const result = await firstValueFrom(ref.closed);
    if (!result) return;
    await this.load(false);
    this.message.set({ kind: 'success', text: result });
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

    for (const currency of (data.currencies ?? []).map((c) => c.code)) {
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
  }

  /** Place le focus sur une case en erreur (en affichant la bonne devise au besoin). */
  private focusField(id: string): void {
    const match = /^(fee|limit)-.+-([A-Z]{3})-/.exec(id);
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
