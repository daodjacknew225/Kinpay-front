import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CURRENCY_KINDS, CURRENCY_KIND_LABELS, CURRENCY_KIND_PLURAL_LABELS } from '../../domain';
import type { CurrencyDto, CurrencyKind } from '../../domain';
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
import { CurrencyDialog } from './currency.dialog';
import type { CurrencyDialogData } from './currency.dialog';
import { LimitsDialog } from './limits.dialog';
import type { LimitsData } from './limits.dialog';
import { RatesFeesDialog } from './rates-fees.dialog';
import type { RatesFeesData } from './rates-fees.dialog';

/**
 * /admin/parametres — « Devises » : deux sections, Monnaies puis Cryptomonnaies (D31), une carte
 * par devise (D27, D28) avec son logo, l'interrupteur Activer / Désactiver et trois options :
 * Modifier, Taux & Frais, Plafonds KYC.
 */
@Component({
  selector: 'kp-currencies-page',
  imports: [
    PageHeaderComponent,
    BadgeComponent,
    IconComponent,
    SpinnerComponent,
    CurrencyLogoComponent,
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
    CURRENCY_KINDS.map((kind) => {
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

  constructor() {
    void this.load();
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
      { currency, canEditRate: this.canEdit(), canEditFees: this.canEditFees() },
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
