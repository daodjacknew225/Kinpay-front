import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  CURRENCY_KINDS,
  CURRENCY_LOGO_MAX_BYTES,
  CURRENCY_LOGO_TYPES,
  CURRENCY_KIND_LABELS,
  CURRENCY_KIND_PLURAL_LABELS,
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
import { CryptoOffersPanelComponent, type CryptoOfferDirection } from './crypto-offers.panel';
import { MobileMoneyCountriesPanelComponent } from './mobile-money-countries.panel';
import { CurrencyDialog } from './currency.dialog';
import type { CurrencyDialogData } from './currency.dialog';
import { LimitsDialog } from './limits.dialog';
import { PartnerCountryDialog } from './partner-country.dialog';
import type { PartnerCountryData } from './partner-country.dialog';
import { decimalError, fromInput, toInput } from './settings-values';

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
    MobileMoneyCountriesPanelComponent,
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

  private cryptoList(direction: CryptoOfferDirection): CryptoOfferCode[] {
    const s = this.cryptoOffers();
    return (direction === 'deposit' ? s?.offers : s?.withdrawalOffers) ?? [];
  }

  /** Ouvre ou ferme une paire dans un sens (« Recevoir » ou « Envoyer »), l'autre sens inchangé. */
  async toggleCryptoOffer(
    code: string,
    direction: CryptoOfferDirection,
    label: string,
    event: Event,
  ): Promise<void> {
    const input = event.target as HTMLInputElement;
    const open = input.checked;
    const current = this.cryptoList(direction);
    input.checked = current.includes(code as CryptoOfferCode);
    const next = open ? [...current, code as CryptoOfferCode] : current.filter((c) => c !== code);
    const body =
      direction === 'deposit'
        ? { offers: next, withdrawalOffers: this.cryptoList('withdrawal') }
        : { offers: this.cryptoList('deposit'), withdrawalOffers: next };
    this.cryptoSaving.set(`${code}/${direction}`);
    try {
      this.cryptoOffers.set(await this.api.updateCryptoOffers(body));
      const verb = direction === 'deposit' ? 'Recevoir' : 'Envoyer';
      this.snackbar.success(`${verb} ${label} ${open ? 'ouvert' : 'fermé'}.`);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.cryptoSaving.set(null);
    }
  }

  /** Crypto dont le logo est en cours d'envoi ou de retrait. */
  readonly cryptoLogoBusy = signal<string | null>(null);

  async uploadCryptoLogo(asset: string, file: File): Promise<void> {
    if (!(CURRENCY_LOGO_TYPES as readonly string[]).includes(file.type)) {
      this.snackbar.error('Format non pris en charge : PNG, JPEG, WebP ou SVG.');
      return;
    }
    if (file.size > CURRENCY_LOGO_MAX_BYTES) {
      this.snackbar.error('Logo trop lourd : 200 Ko au plus.');
      return;
    }
    await this.saveCryptoLogo(asset, () => this.api.uploadCryptoLogo(asset, file), 'modifié');
  }

  async removeCryptoLogo(asset: string): Promise<void> {
    await this.saveCryptoLogo(asset, () => this.api.removeCryptoLogo(asset), 'retiré');
  }

  private async saveCryptoLogo(
    asset: string,
    call: () => Promise<CryptoOffersSettingsDto>,
    done: string,
  ): Promise<void> {
    this.cryptoLogoBusy.set(asset);
    try {
      this.cryptoOffers.set(await call());
      this.snackbar.success(`Logo ${asset} ${done}.`);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.cryptoLogoBusy.set(null);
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
