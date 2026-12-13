import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  CURRENCY_KINDS,
  CURRENCY_KIND_LABELS,
  CURRENCY_KIND_PLURAL_LABELS,
  FOREIGN_AMOUNT_DECIMALS,
  formatDateTime,
  formatNumber,
} from '../../domain';
import type {
  CryptoOfferCode,
  CryptoOffersSettingsDto,
  CurrencyDto,
  CurrencyKind,
  PartnerCountryDto,
  RateAutomationDto,
} from '../../domain';
import type { BadgeVariant } from '../../shared/ui/badge.component';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { ConfirmDialog } from '../../shared/ui/confirm.dialog';
import { CurrencyLogoComponent } from '../../shared/ui/currency-logo.component';
import type { ConfirmData } from '../../shared/ui/confirm.dialog';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { CryptoOffersPanelComponent } from './crypto-offers.panel';
import { CurrencyDialog } from './currency.dialog';
import type { CurrencyDialogData } from './currency.dialog';
import { LimitsDialog } from './limits.dialog';
import { PartnerCountryDialog } from './partner-country.dialog';
import type { PartnerCountryData } from './partner-country.dialog';
import { decimalError, describeTiers, fromInput, toInput } from './settings-values';

/** Sections affichées : les cryptomonnaies sont masquées, la crypto passe par « Crypto money » (D50). */
const VISIBLE_KINDS: readonly CurrencyKind[] = CURRENCY_KINDS.filter((kind) => kind !== 'CRYPTO');

/** Marge des cours automatiques : 20 % au plus (D48). */
const MAX_MARGIN = 20;
import type { LimitsData } from './limits.dialog';
import { RatesFeesDialog } from './rates-fees.dialog';
import type { RatesFeesData } from './rates-fees.dialog';

/**
 * /admin/parametres — « Devises » : deux sections, Monnaies puis Cryptomonnaies (D31), une carte
 * par devise (D27, D28) avec son logo, l'interrupteur Activer / Désactiver et trois options :
 * Modifier, Taux & Frais, Plafonds KYC. Puis les pays du mobile money (D47) : activation, cours
 * KinPay de leur devise et frais par pays. En tête, les cours automatiques (D48) : marché ± marge.
 */
@Component({
  selector: 'kp-currencies-page',
  imports: [
    PageHeaderComponent,
    BadgeComponent,
    IconComponent,
    SpinnerComponent,
    CurrencyLogoComponent,
    CryptoOffersPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './currencies.page.html',
  styleUrl: './currencies.page.scss',
})
export class CurrenciesPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly store = inject(AuthStore);
  private readonly snackbar = inject(SnackbarService);

  readonly kindLabels = CURRENCY_KIND_LABELS;
  readonly kindPluralLabels = CURRENCY_KIND_PLURAL_LABELS;

  readonly currencies = signal<CurrencyDto[]>([]);
  readonly loading = signal(true);
  /** Devise dont l'état est en cours de modification (interrupteur). */
  readonly toggling = signal<string | null>(null);

  readonly canEdit = computed(() => this.store.can('CURRENCIES', 'EDIT'));
  readonly canViewFees = computed(() => this.store.can('FEES'));
  readonly canEditFees = computed(() => this.store.can('FEES', 'EDIT'));
  /** Une section par type ; la section Cryptomonnaies s'affiche aussi vide, pour pouvoir en ajouter. */
  readonly sections = computed(() =>
    VISIBLE_KINDS.map((kind) => {
      const items = this.currencies().filter((c) => c.kind === kind);
      const active = items.filter((c) => c.isActive).length;
      const noun = kind === 'CRYPTO' ? 'crypto' : 'monnaie';
      const summary =
        items.length === 0
          ? `Aucune ${noun} pour l'instant`
          : `${items.length} ${noun}${items.length > 1 ? 's' : ''} · ${
              active === 1 ? '1 active' : `${active} actives`
            }`;
      return { kind, items, summary };
    }),
  );

  /** Pays du mobile money (D47) ; vide si la liste n'a pas pu être chargée. */
  readonly countries = signal<PartnerCountryDto[]>([]);
  readonly countryToggling = signal<string | null>(null);
  readonly countrySummary = computed(() => {
    const list = this.countries();
    const open = list.filter((c) => c.available).length;
    return `${list.length} pays · ${open === 1 ? '1 proposé' : `${open} proposés`} aux clients`;
  });

  /** Cours automatiques (D48) ; null tant qu'ils ne sont pas chargés. */
  readonly automation = signal<RateAutomationDto | null>(null);
  readonly autoEditing = signal(false);
  readonly autoBusy = signal(false);
  readonly autoEnabledDraft = signal(true);
  readonly autoMarginDraft = signal('');
  readonly autoMarginError = computed(() => {
    const e = decimalError(this.autoMarginDraft(), 'percent', true);
    if (e) return e;
    return Number(fromInput(this.autoMarginDraft())) > MAX_MARGIN
      ? `${MAX_MARGIN} % au plus.`
      : null;
  });
  /** Marge en vigueur si les cours sont automatiques (fenêtres de saisie des cours). */
  readonly autoMargin = computed(() => {
    const a = this.automation();
    return a?.enabled ? a.margin : null;
  });

  constructor() {
    void this.load();
    void this.loadCountries();
    void this.loadAutomation();
    void this.loadCryptoOffers();
  }

  /** Crypto money (D50) : paires crypto / réseau proposées ; null si non chargées. */
  readonly cryptoOffers = signal<CryptoOffersSettingsDto | null>(null);
  readonly cryptoSaving = signal<string | null>(null);

  async loadCryptoOffers(): Promise<void> {
    try {
      this.cryptoOffers.set(await this.api.cryptoOffers());
    } catch {
      this.cryptoOffers.set(null);
    }
  }

  cryptoOpen(code: string): boolean {
    return (this.cryptoOffers()?.offers ?? []).includes(code as CryptoOfferCode);
  }

  async toggleCryptoOffer(code: string, label: string, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const open = input.checked;
    input.checked = this.cryptoOpen(code);
    const current = this.cryptoOffers()?.offers ?? [];
    const offers = open ? [...current, code as CryptoOfferCode] : current.filter((c) => c !== code);
    this.cryptoSaving.set(code);
    try {
      this.cryptoOffers.set(await this.api.updateCryptoOffers({ offers }));
      this.snackbar.success(`${label} ${open ? 'proposé' : 'retiré'}.`);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.cryptoSaving.set(null);
    }
  }

  async loadAutomation(): Promise<void> {
    try {
      this.automation.set(await this.api.rateAutomation());
    } catch {
      this.automation.set(null);
    }
  }

  autoSummary(a: RateAutomationDto): string {
    return a.enabled
      ? `Chaque jour : cours du marché − ${this.percent(a.margin)} à l’achat, + ${this.percent(a.margin)} à la vente`
      : 'Désactivés : les cours se saisissent à la main';
  }

  lastRun(a: RateAutomationDto): string {
    return a.lastRunAt
      ? `Dernière mise à jour le ${formatDateTime(a.lastRunAt)}`
      : 'Pas encore de mise à jour';
  }

  editAutomation(): void {
    const a = this.automation();
    if (!a) return;
    this.autoEnabledDraft.set(a.enabled);
    this.autoMarginDraft.set(toInput(a.margin));
    this.autoEditing.set(true);
  }

  async saveAutomation(): Promise<void> {
    if (this.autoMarginError()) return;
    this.autoBusy.set(true);
    try {
      this.automation.set(
        await this.api.updateRateAutomation({
          enabled: this.autoEnabledDraft(),
          margin: fromInput(this.autoMarginDraft())!,
        }),
      );
      this.autoEditing.set(false);
      this.snackbar.success('Cours automatiques enregistrés.');
      await this.loadCountries();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.autoBusy.set(false);
    }
  }

  async runAutomation(): Promise<void> {
    this.autoBusy.set(true);
    try {
      this.automation.set(await this.api.runRateAutomation());
      this.snackbar.success('Cours mis à jour depuis le marché.');
      await this.loadCountries();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
      await this.loadAutomation();
    } finally {
      this.autoBusy.set(false);
    }
  }

  private percent(value: string): string {
    return `${formatNumber(Number(value))} %`;
  }

  async loadCountries(): Promise<void> {
    try {
      this.countries.set(await this.api.partnerCountries());
    } catch {
      this.countries.set([]);
    }
  }

  countryState(c: PartnerCountryDto): { label: string; variant: BadgeVariant } {
    if (c.available) return { label: 'Proposé', variant: 'success' };
    if (!c.isActive) return { label: 'Désactivé', variant: 'neutral' };
    return { label: 'Cours à saisir', variant: 'warning' };
  }

  /** « 1 XOF = 4,5 FC » ; achat / vente s'ils diffèrent. */
  countryRate(c: PartnerCountryDto): string {
    if (c.home) return 'Devise de référence';
    if (!c.rate) return 'À saisir';
    const buy = formatNumber(Number(c.rate.buy), 8);
    const sell = formatNumber(Number(c.rate.sell), 8);
    return `1 ${c.currency} = ${buy === sell ? buy : `${buy} / ${sell}`} FC`;
  }

  countryFees(c: PartnerCountryDto, direction: 'DEPOSIT' | 'WITHDRAWAL'): string {
    if (c.home) return 'Grille « Mobile money » (CDF)';
    const tiers = c.fees[direction]?.tiers ?? [];
    return tiers.length ? describeTiers(tiers, c.currency, FOREIGN_AMOUNT_DECIMALS) : 'Sans frais';
  }

  networks(c: PartnerCountryDto): string {
    return c.networks.map((n) => n.name).join(', ');
  }

  async editCountry(c: PartnerCountryDto): Promise<void> {
    const ref = this.dialog.open<string, PartnerCountryData>(PartnerCountryDialog as never, {
      data: {
        country: c,
        sameCurrency: this.countries()
          .filter((x) => x.currency === c.currency && x.code !== c.code)
          .map((x) => x.name),
        canEditRate: this.canEdit(),
        canEditFees: this.canEditFees(),
        autoMargin: this.autoMargin(),
      },
      panelClass: ['kp-dialog-panel', 'kp-dialog-panel--xl'],
      ariaLabelledBy: 'partner-country-title',
    });
    const result = await firstValueFrom(ref.closed);
    if (!result) return;
    this.snackbar.success(result);
    await this.loadCountries();
  }

  /** Activer / désactiver un pays : effet immédiat pour les clients (pas de confirmation). */
  async toggleCountry(c: PartnerCountryDto, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const active = input.checked;
    input.checked = c.isActive;
    this.countryToggling.set(c.code);
    try {
      await this.api.updatePartnerCountry(c.code, { isActive: active });
      this.snackbar.success(`${c.name} ${active ? 'activé' : 'désactivé'}.`);
      await this.loadCountries();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.countryToggling.set(null);
    }
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.currencies.set((await this.api.settings()).currencies ?? []);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.loading.set(false);
    }
  }

  decimalsLabel(c: CurrencyDto): string {
    return c.decimals === 0
      ? 'montants entiers'
      : `${c.decimals} décimale${c.decimals > 1 ? 's' : ''}`;
  }

  add(kind: CurrencyKind): Promise<void> {
    return this.open<CurrencyDialogData>(
      CurrencyDialog,
      { mode: 'create', kind },
      'currency-title',
    );
  }

  edit(currency: CurrencyDto): Promise<void> {
    return this.open<CurrencyDialogData>(
      CurrencyDialog,
      { mode: 'edit', currency },
      'currency-title',
    );
  }

  ratesAndFees(currency: CurrencyDto): Promise<void> {
    return this.open<RatesFeesData>(
      RatesFeesDialog,
      {
        currency,
        canEditRate: this.canEdit(),
        canEditFees: this.canEditFees(),
        autoMargin: this.autoMargin(),
      },
      'rates-fees-title',
      'kp-dialog-panel--xl',
    );
  }

  limits(currency: CurrencyDto): Promise<void> {
    return this.open<LimitsData>(
      LimitsDialog,
      { currency, canEdit: this.canEditFees() },
      'limits-title',
      'kp-dialog-panel--wide',
    );
  }

  /** Interrupteur de la carte : la désactivation demande une confirmation. */
  async toggle(currency: CurrencyDto, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const active = input.checked;
    // L'interrupteur ne bascule qu'une fois le changement enregistré (et confirmé pour une désactivation).
    input.checked = currency.isActive;
    if (!active) {
      const ref = this.dialog.open<boolean, ConfirmData>(ConfirmDialog, {
        data: {
          title: `Désactiver ${currency.code} ?`,
          message: `${currency.name} ne sera plus proposée. Ses taux, frais et plafonds sont conservés et reviennent si vous la réactivez.`,
          confirmLabel: 'Désactiver',
          danger: true,
        },
        panelClass: 'kp-dialog-panel',
        ariaLabelledBy: 'confirm-title',
      });
      if (!(await firstValueFrom(ref.closed))) return;
    }
    this.toggling.set(currency.code);
    try {
      await this.api.updateCurrency(currency.code, { isActive: active });
      this.snackbar.success(`Devise ${currency.code} ${active ? 'activée' : 'désactivée'}.`);
      await this.load();
    } catch (err) {
      input.checked = currency.isActive;
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.toggling.set(null);
    }
  }

  private async open<D>(
    component: Parameters<Dialog['open']>[0],
    data: D,
    labelledBy: string,
    size?: string,
  ): Promise<void> {
    const ref = this.dialog.open<string, D>(component as never, {
      data,
      panelClass: size ? ['kp-dialog-panel', size] : 'kp-dialog-panel',
      ariaLabelledBy: labelledBy,
    });
    const result = await firstValueFrom(ref.closed);
    if (!result) return;
    this.snackbar.success(result);
    await this.load();
  }
}
